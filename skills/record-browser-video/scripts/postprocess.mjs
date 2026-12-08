#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  })
}

function hasCommand(cmd) {
  try {
    run('which', [cmd])
    return true
  } catch {
    return false
  }
}

function probeVideo(filePath) {
  const out = run('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height,r_frame_rate:format=duration',
    '-of',
    'json',
    filePath,
  ])
  const parsed = JSON.parse(out)
  const stream = parsed.streams?.[0]
  if (!stream) {
    throw new Error(`No video stream found in ${filePath}`)
  }
  const duration = Number(parsed.format?.duration ?? 0)
  return {
    width: Number(stream.width),
    height: Number(stream.height),
    duration,
  }
}

function detectFreezes(filePath, maxPauseSec, duration) {
  if (!maxPauseSec || maxPauseSec <= 0) return []
  const res = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-i',
      filePath,
      '-vf',
      `freezedetect=n=0.003:d=${maxPauseSec.toFixed(2)}`,
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' }
  )
  const stderr = res.stderr || ''
  const freezes = []
  let currentStart = null
  for (const line of stderr.split('\n')) {
    const startMatch = line.match(/freeze_start:\s*([0-9.]+)/)
    if (startMatch) {
      currentStart = Number(startMatch[1])
      continue
    }
    const endMatch = line.match(/freeze_end:\s*([0-9.]+)/)
    if (endMatch && currentStart !== null) {
      freezes.push({ start: currentStart, end: Number(endMatch[1]) })
      currentStart = null
    }
  }
  if (currentStart !== null && duration > currentStart) {
    freezes.push({ start: currentStart, end: duration })
  }
  return freezes
}

function subtractIntervals(cuts, protectedIntervals) {
  let result = [...cuts]
  for (const p of protectedIntervals) {
    const next = []
    for (const c of result) {
      if (p.end <= c.start || p.start >= c.end) {
        next.push(c)
      } else {
        if (c.start < p.start) next.push({ start: c.start, end: p.start })
        if (c.end > p.end) next.push({ start: p.end, end: c.end })
      }
    }
    result = next
  }
  return result.filter((c) => c.end - c.start > 0.15)
}

function buildKeepSegments(duration, cuts) {
  if (!cuts.length) return [{ start: 0, end: duration }]
  const sorted = [...cuts].sort((a, b) => a.start - b.start)
  const keeps = []
  let cursor = 0
  for (const cut of sorted) {
    if (cut.start > cursor) {
      keeps.push({ start: cursor, end: cut.start })
    }
    cursor = Math.max(cursor, cut.end)
  }
  if (cursor < duration) {
    keeps.push({ start: cursor, end: duration })
  }
  return keeps.filter((k) => k.end - k.start > 0.05)
}

function mapTime(t, keeps) {
  let acc = 0
  for (const k of keeps) {
    if (t <= k.start) return acc
    if (t <= k.end) return acc + (t - k.start)
    acc += k.end - k.start
  }
  return acc
}

function buildZoomFilter(zooms, width, height, fps) {
  if (!zooms || zooms.length === 0) return null
  const ease = (z) => z.easeSec ?? 0.35

  // Build piecewise zoom expression z(t) and focus coordinates cx(t), cy(t) in normalized 0..1 space.
  // Use `on / fps` for time in zoompan with d=1 (1 input frame -> 1 output frame).
  const tExpr = `(on/${fps})`
  const zoomTerms = zooms.map((z) => {
    const s = Number(z.start)
    const e = Number(z.end)
    const ez = Math.min(ease(z), (e - s) / 2.2)
    const delta = Number(z.scale) - 1
    const rampIn = `clip((${tExpr}-${s})/${ez},0,1)`
    const rampOut = `clip((${e}-${tExpr})/${ez},0,1)`
    const env = `min(${rampIn},${rampOut})`
    // Smoothstep 3x^2 - 2x^3 for natural ease-in-out
    const smooth = `(${env}*${env}*(3-2*${env}))`
    return `(${delta}*${smooth})`
  })

  const zExpr = `1+${zoomTerms.join('+')}`

  // Weighted target focus center based on active zoom window
  const activeCx = zooms.reduceRight((fallback, z) => {
    const nx = z.x > 1 ? z.x / width : z.x
    return `if(between(${tExpr},${z.start},${z.end}),${nx.toFixed(4)},${fallback})`
  }, '0.5')

  const activeCy = zooms.reduceRight((fallback, z) => {
    const ny = z.y > 1 ? z.y / height : z.y
    return `if(between(${tExpr},${z.start},${z.end}),${ny.toFixed(4)},${fallback})`
  }, '0.5')

  const xExpr = `clip(iw*${activeCx}-iw/zoom/2,0,iw-iw/zoom)`
  const yExpr = `clip(ih*${activeCy}-ih/zoom/2,0,ih-ih/zoom)`

  // Upscale 2x before zoompan to eliminate sub-pixel rounding jitter
  return `scale=iw*2:ih*2:flags=lanczos,zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=1:fps=${fps}:s=${width}x${height}`
}

function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function renderCardSegment({ card, subtitle, duration = 1.4 }, width, height, fps, outPath, tmpDir, idx) {
  const dur = Number(duration)
  if (hasCommand('rsvg-convert')) {
    const svgPath = path.join(tmpDir, `card-${idx}.svg`)
    const pngPath = path.join(tmpDir, `card-${idx}.png`)
    const titleSize = Math.max(28, Math.round(height * 0.048))
    const subSize = Math.max(18, Math.round(height * 0.026))
    const titleY = subtitle ? Math.round(height * 0.47) : Math.round(height * 0.52)
    const subY = Math.round(height * 0.56)

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect x="${Math.round(width / 2 - 36)}" y="${titleY - titleSize - 20}" width="72" height="5" rx="2.5" fill="#ff5c35"/>
  <text x="50%" y="${titleY}" text-anchor="middle" fill="#f8fafc" font-family="-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(card)}</text>
  ${subtitle ? `<text x="50%" y="${subY}" text-anchor="middle" fill="#94a3b8" font-family="-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif" font-size="${subSize}" font-weight="500">${escapeXml(subtitle)}</text>` : ''}
</svg>`
    fs.writeFileSync(svgPath, svg, 'utf8')
    run('rsvg-convert', ['-w', String(width), '-h', String(height), svgPath, '-o', pngPath])
    run('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-loop',
      '1',
      '-i',
      pngPath,
      '-t',
      String(dur),
      '-r',
      String(fps),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'fast',
      '-crf',
      '18',
      outPath,
    ])
    return
  }

  // Fallback without rsvg-convert: clean slate transition
  run('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `color=c=0x0f172a:s=${width}x${height}:r=${fps}:d=${dur}`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'fast',
    '-crf',
    '18',
    outPath,
  ])
}

function processVideoClip(clip, width, height, fps, defaultMaxPauseSec, outPath, tmpDir, idx) {
  const info = probeVideo(clip.path)
  const maxPauseSec = clip.maxPauseSec ?? defaultMaxPauseSec
  const zooms = clip.zooms ?? []

  // Step 1: Detect freezes and cut excess pause time outside zoom windows
  const freezes = detectFreezes(clip.path, maxPauseSec, info.duration)
  const rawCuts = freezes
    .map((f) => ({ start: f.start + maxPauseSec, end: f.end }))
    .filter((c) => c.end - c.start > 0.15)
  const protectedWindows = zooms.map((z) => ({ start: z.start, end: z.end }))
  const cuts = subtractIntervals(rawCuts, protectedWindows)
  const keeps = buildKeepSegments(info.duration, cuts)

  let workingInput = clip.path
  let mappedZooms = zooms

  if (keeps.length > 0 && cuts.length > 0) {
    const trimmedPath = path.join(tmpDir, `clip-${idx}-trimmed.mp4`)
    const filterParts = []
    const concatInputs = []
    keeps.forEach((seg, i) => {
      filterParts.push(
        `[0:v]trim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`
      )
      concatInputs.push(`[v${i}]`)
    })
    filterParts.push(`${concatInputs.join('')}concat=n=${keeps.length}:v=1:a=0[vout]`)

    run('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      clip.path,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[vout]',
      '-r',
      String(fps),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'fast',
      '-crf',
      '16',
      trimmedPath,
    ])

    workingInput = trimmedPath
    mappedZooms = zooms.map((z) => ({
      ...z,
      start: Number(mapTime(z.start, keeps).toFixed(3)),
      end: Number(mapTime(z.end, keeps).toFixed(3)),
    }))
  }

  // Step 2: Normalize dimensions/fps and apply smooth zoom keyframes if any
  const vfChain = [
    `fps=${fps}`,
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a`,
    'setsar=1',
  ]
  const zoomFilter = buildZoomFilter(mappedZooms, width, height, fps)
  if (zoomFilter) {
    vfChain.push(zoomFilter)
  }

  run('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    workingInput,
    '-vf',
    vfChain.join(','),
    '-r',
    String(fps),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'fast',
    '-crf',
    '18',
    outPath,
  ])
}

function parseArgs(argv) {
  const args = {}
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--plan') args.plan = argv[++i]
    else if (arg === '--help' || arg === '-h') args.help = true
  }
  return args
}

function main() {
  const args = parseArgs(process.argv)
  if (args.help || !args.plan) {
    console.log(
      'Usage: node postprocess.mjs --plan <plan.json | ->\n\n' +
        'Plan JSON:\n' +
        '{\n' +
        '  "output": "/abs/path/out.mp4",\n' +
        '  "fps": 30,\n' +
        '  "maxPauseSec": 1.2,\n' +
        '  "clips": [\n' +
        '    { "path": "/abs/clip1.mp4", "zooms": [{ "start": 2, "end": 4.5, "x": 0.5, "y": 0.4, "scale": 1.5 }] },\n' +
        '    { "card": "Tab closed mid-deploy", "subtitle": "Reopening in a new tab", "duration": 1.4 },\n' +
        '    { "path": "/abs/clip2.mp4" }\n' +
        '  ]\n' +
        '}'
    )
    process.exit(args.help ? 0 : 1)
  }

  const raw = args.plan === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(args.plan, 'utf8')
  const plan = JSON.parse(raw)
  if (!plan.output || !Array.isArray(plan.clips) || plan.clips.length === 0) {
    throw new Error('Plan must include "output" and a non-empty "clips" array')
  }

  const firstVideo = plan.clips.find((c) => c.path)
  if (!firstVideo) {
    throw new Error('Plan must include at least one video clip with "path"')
  }
  const baseInfo = probeVideo(firstVideo.path)
  const width = (plan.width ?? baseInfo.width) & ~1
  const height = (plan.height ?? baseInfo.height) & ~1
  const fps = plan.fps ?? 30
  const maxPauseSec = plan.maxPauseSec ?? 1.2

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rbv-'))
  try {
    const segmentPaths = []
    plan.clips.forEach((item, idx) => {
      const segOut = path.join(tmpDir, `seg-${String(idx).padStart(3, '0')}.mp4`)
      if (item.card) {
        renderCardSegment(item, width, height, fps, segOut, tmpDir, idx)
      } else if (item.path) {
        processVideoClip(item, width, height, fps, maxPauseSec, segOut, tmpDir, idx)
      } else {
        throw new Error(`Clip at index ${idx} must have either "path" or "card"`)
      }
      segmentPaths.push(segOut)
    })

    fs.mkdirSync(path.dirname(path.resolve(plan.output)), { recursive: true })
    if (segmentPaths.length === 1) {
      run('ffmpeg', [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        segmentPaths[0],
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        plan.output,
      ])
    } else {
      const listPath = path.join(tmpDir, 'concat.txt')
      fs.writeFileSync(
        listPath,
        segmentPaths.map((p) => `file '${p.replaceAll("'", "'\\''")}'`).join('\n'),
        'utf8'
      )
      run('ffmpeg', [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'fast',
        '-crf',
        '18',
        '-movflags',
        '+faststart',
        plan.output,
      ])
    }

    const finalInfo = probeVideo(plan.output)
    console.log(
      JSON.stringify({
        output: path.resolve(plan.output),
        width: finalInfo.width,
        height: finalInfo.height,
        durationSec: Number(finalInfo.duration.toFixed(2)),
        segments: segmentPaths.length,
      })
    )
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main()
