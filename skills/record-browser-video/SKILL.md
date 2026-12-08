---
name: record-browser-video
description: Use when asked to record a browser demo, walkthrough, or bug reproduction video, especially across multiple tabs or browsers.
---

# Record browser video

Load [browser-tools](../browser-tools/SKILL.md) first to pick the right browser tool and profile.

## Two-phase capture

Never record while exploring the UI, because model round-trips create long frozen pauses in the video.

1. **Explore with recording off.** Walk the flow once to collect exact selectors, URLs, and timing, and reset any test state afterward.
2. **Record in one script.** Run the full interaction inside a single script call (such as one `execute` script with `browse`) with recording enabled, adding short 300 to 600 ms pauses only where a viewer needs to read a state change.

## Smooth cursor and click pulses

Before calling `recording({ action: "start" })` on each tab, inject [`scripts/cursor-overlay.js`](scripts/cursor-overlay.js) with `eval`. Re-inject it after any full-page navigation that reloads the document.

- The overlay listens to `pointermove` and `pointerdown` in capture phase, gliding a cursor to each target and rendering an expanding click ring.
- Call `window.__demoOverlay.caption("Short label")` to show a bottom caption pill, and pass `""` to hide it.
- Call `window.__demoOverlay.remove()` after stopping the recording if the tab stays open.

## Zoom, pause trimming, and cross-tab stitching

Browser tab recorders stop when a tab closes or focus switches to another tab or browser. Always deliver one continuous `.mp4` by post-processing the raw clips with [`scripts/postprocess.mjs`](scripts/postprocess.mjs) (requires `ffmpeg`; uses `rsvg-convert` for sharp chapter cards when available).

- Record each tab or browser segment to its own `.mp4` and log the elapsed seconds (`(Date.now() - clipStart) / 1000`) of any UI moment you want to zoom into.
- Apply zoom in post-processing rather than CSS `transform`, because CSS zoom breaks `position: fixed` modals and sticky headers.
- Insert a short chapter card (`1.2` to `1.5` s) wherever the flow closes a tab, switches tabs, or switches browsers.
- Leave `maxPauseSec` at `1.2` (default) so any remaining frozen waits are capped while zoom holds stay intact.

Example plan passed to `node <skill-dir>/scripts/postprocess.mjs --plan /path/to/plan.json`:

```json
{
  "output": "/abs/path/bug-repro.mp4",
  "fps": 30,
  "maxPauseSec": 1.2,
  "clips": [
    {
      "path": "/abs/path/part1.mp4",
      "zooms": [{ "start": 2.4, "end": 4.2, "x": 0.5, "y": 0.48, "scale": 1.45 }]
    },
    {
      "card": "Tab closed mid-deploy",
      "subtitle": "Reopening /integrations/active in a new tab",
      "duration": 1.4
    },
    {
      "path": "/abs/path/part2.mp4",
      "zooms": [{ "start": 3.0, "end": 5.5, "x": 0.5, "y": 0.35, "scale": 1.4 }]
    }
  ]
}
```

## Delivering the video

- Include screenshots only when the user asks for them or when a static visual diff is needed.
- Verify the final `.mp4` duration and dimensions from `postprocess.mjs` JSON output before sharing it.
- Clean up test data and close all tabs you opened.
