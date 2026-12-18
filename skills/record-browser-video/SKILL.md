---
name: record-browser-video
description: Use when asked to record a browser demo, walkthrough, or bug reproduction video, especially across multiple tabs or browsers.
---

# Record browser video

Load [browser-tools](../browser-tools/SKILL.md) first to pick the right browser tool and profile.

## Two-phase capture

Never record while exploring the UI, because model round-trips create long frozen pauses in the video.

1. **Explore with recording off.** Walk the flow once to collect exact selectors, URLs, and timing, and reset any test state afterward.
2. **Record in one script.** Run the full interaction inside a single script call (such as one `execute` script with `browse`) with recording enabled.

## Human-speed pacing and cursor motion

Before calling `recording({ action: "start" })` on each tab, inject [`scripts/cursor-overlay.js`](scripts/cursor-overlay.js) with `eval`. Re-inject it after any full-page navigation that reloads the document.

- The overlay listens to `pointermove` and `pointerdown` in capture phase, gliding a cursor to each target over `240` ms and rendering an expanding click ring.
- Hover every click target and wait `350` to `450` ms before clicking so the cursor visibly arrives on the control before the click fires. Clicking directly without hovering makes the UI jump before the viewer sees the pointer move.
- Pause `400` to `700` ms after every action (clicks, menu opens, typing, navigation) so each step reads as a distinct beat.
- Type visible form text at human speed (`30` ms per character instead of an instant fill), then pause `400` to `600` ms before moving the cursor to the next button.
- Hold `1.5` to `2.5` s on key outcomes (modals, error states, toasts, final state) so a viewer can read the text without pausing playback.
- Prefer chapter cards between scenes over `window.__demoOverlay.caption("Short label")`, because the bottom-center caption pill can overlap toasts and footers. Pass `""` to hide a caption if you use one.
- Call `window.__demoOverlay.remove()` after stopping the recording if the tab stays open.

## Zoom, pause trimming, and cross-tab stitching

Browser tab recorders stop when a tab closes or focus switches to another tab or browser. Always deliver one continuous `.mp4` by post-processing the raw clips with [`scripts/postprocess.mjs`](scripts/postprocess.mjs) (requires `ffmpeg`; uses `rsvg-convert` for sharp chapter cards when available).

- Record each tab or browser segment to its own `.mp4` and log the elapsed seconds (`(Date.now() - clipStart) / 1000`) of any UI moment you want to zoom into.
- Keep the viewport uncropped by default so modals and toasts stay in frame. Add post-processing `zooms` only when magnifying a small detail, and avoid CSS `transform` zoom because it breaks `position: fixed` modals and sticky headers.
- Insert a short chapter card (`1.5` to `2.0` s) between distinct scenarios or whenever the flow closes a tab, switches tabs, or switches browsers.
- Leave `maxPauseSec` at `0` (default) for single-script captures. `ffmpeg` `freezedetect` treats small cursor glides and single-character typing on a full viewport as freezes and will cut them out; set a positive `maxPauseSec` only when trimming genuinely stalled raw clips.

Example plan passed to `node <skill-dir>/scripts/postprocess.mjs --plan /path/to/plan.json`:

```json
{
  "output": "/abs/path/bug-repro.mp4",
  "fps": 30,
  "maxPauseSec": 0,
  "clips": [
    {
      "path": "/abs/path/part1.mp4"
    },
    {
      "card": "Tab closed mid-deploy",
      "subtitle": "Reopening /integrations/active in a new tab",
      "duration": 1.8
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
- Verify the final `.mp4` duration, dimensions, and key frames before sharing it.
- Clean up test data and close all tabs you opened.
