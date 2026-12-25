# Virtual editor and tiled Rainfall (2026-12-24 WITA)

The spreadsheet keeps a bounded viewport window, with six rows of overscan on
each side and a reusable row pool. Logical row indices are independent of DOM
indices. Rainfall uses 16-row canvas tiles and a fixed viewport; cached tiles
are translated together instead of redrawn for every playback tick. A shared
fractional offset from the transport clock moves the foreground spreadsheet and
Rainfall together, leaving the audio engine unchanged.

## Instrumented cloud Chromium comparison

At a 360 CSS-pixel iframe width, same existing project, unified Rainfall, 6
frames/row, 150 tempo, audio muted, 1.5-second warm-up, then approximately ten
seconds of playback. The sample crosses the first pattern transition. Baseline
is source d359b9a (previous deployed version). These are one instrumented
browser run each, **not measurements on the user's Android device**. Browser
load and profiling overhead affect FPS.

| Metric | Before | After |
|---|---:|---:|
| Window duration (ms) | 10,088 | 10,008 |
| Last displayed tick advance | 605 | 595 |
| requestAnimationFrame callbacks/s | 29.5 | 54.3 |
| 95th-percentile frame interval (ms) | 66.6 | 33.3 |
| Intervals over 25 ms | 210 | 36 |
| Gradient creations (all canvases) | 38,435 | 2,445 |
| Bounding-rect reads | 385 | 7 |
| Mounted spreadsheet data rows at sample end | 80 | 23 |
| Mounted spreadsheet inputs | 960 | 276 |
| DOM MutationObserver records | 3,370 | 12,893 |

The gradient count fell 93.6%. The higher mutation count reflects recycled
row bindings and more delivered visual frames; the overall measured workload
still improved. There is no new FPS throttle or change to transport timing.

For reproduction, copy the previous and current `dist/` directories to
separate temporary same-origin preview directories, include
`tools/tracker-visual-probe.js` in each temporary HTML head, then use a 360px
iframe and click Run silent 10s benchmark. Use the same existing project,
settings and viewport for each. The script mutes audio before it starts.
Remove the probe from production HTML. The counters wrap canvas and geometry
methods and observe DOM mutations, so profiling overhead is expected.

Integration QA: desktop follow playback marker alignment 0px; mobile data
rows 28px; keyboard navigation across a recycled range; distant song seek;
256-step macro with only 21 mounted rows; comparison, color, unified/separate
layout, and live Sequence/Macros tab switches tested. Unit tests cover window
bounds/overscan and tile cache, prediction and reuse.

## Adjacent occurrence streaming (follow-up)

In Song playback with Follow-mode enabled, the virtual spreadsheet now spans
the current order occurrence plus its previous and next occurrences, retaining
only the viewport and overscan. Neighbor rows are read-only and dimmed; absolute
timeline keys distinguish repeated uses of the same pattern and song-loop
iterations. On a boundary the already-mounted neighbor nodes are promoted;
the pattern selector and order strip are retained instead of recreated.
Rainfall keeps its live timeline tiles across the switch and dims neighboring
areas using compositor overlays. Explicit seeks reconstruct a bounded exact
history tail; normal playback uses carried history and forecast.

Desktop Chromium P01 row 076 → P02 transition: 23 of 27 mounted row nodes kept
their same absolute key and pool slot; all 10 prefetched next-pattern rows
were promoted, tile starts 64 and 80 retained, all rows 28 px, marker alignment
within 0.001 px. At 360px, 23 rows mounted near the boundary (9 next or 11
previous), no horizontal overflow; P03 (80 rows) → P04 (64 rows) and P82 →
P01 song-loop wrap passed. Nineteen tests passed. No device FPS claim.

## Smooth horizontal pitch motion

The 16-row cache now has a stationary background/gutter strip and one clipped
foreground strip per pitch axis (four in Separate, one in Unified). Vertical
transforms continue following the row clock. When an auto-fit range changes,
the affected foreground tiles repaint once at the new pitch projection.
A 220 ms transform-only CSS/Web Animations transition maps the new pixels
from their previous visible x coordinates to the target. If interrupted, the
next transition starts at the current eased projection, not the stale target.
The note gutters, voice dividers and row marker never horizontally scale.
Axis labels and voice meter positions follow the same interpolated projection;
reduced-motion mode snaps and actual viewport resize resets the transform.

Unit tests verify the affine mapping, fractional widths, rapid retargeting,
completion and reduced motion. All existing tests remain in the suite.
Browser preview could not be opened in this run (cloud browser unavailable);
visual performance on a physical phone remains unmeasured.

## Recycled canvas backing stores and pitch reprojection (v54)

Previously the tile pool detached/re-appended canvases as their logical row
keys changed; a pitch fit change invalidated the raster key of every foreground
tile. Now canvas slots and their 2D contexts remain mounted, with inactive slots
hidden instead of discarded. The bounded high-water capacity depends on actual
viewport dimensions (visible tile count plus edge/spare capacity), not row
position. A fixed-size playback viewport never explicitly rewrites backing
dimensions after warm-up. Frame-list containers are reused on eviction; exact
forecast data still gets regenerated as needed. Unchanged tile sets take a
constant fast path that only updates the time-strip transform.

Each foreground tile records the source pitch projection of its raster.
A new horizontal camera projection is an affine CSS transform of the existing
pixels; note centers remain exact even if tiles have different raster bases.
Sources include the whole tile (including overscan), so clips can reveal
previously off-axis notes. If zoom stretches glyphs by more than 20–25%,
after the 220 ms motion settles the renderer refreshes at most **one** such
retained tile per animation frame across all four voices. New/edited tiles
remain synchronous; a pure horizontal pan needs no rerasterization.
Actual resize and mode switches preserve correct dimensions and clipping.
Audio buffering is untouched.

### Instrumented 360px iframe, muted, Separate, Default color

Same pre-existing project The Long Way Home, 6 frames/row, tempo 150; 1.5 s
warm-up and approximately 10 s measured playback (around 600 tracker ticks).
Cloud Chromium only, one run each; this is not hardware/GC profiling on the
reported M4 or an Android device.

| Metric | v53 | Recycled pool |
| --- | ---: | ---: |
| Elapsed | 10,007 ms | 10,046 ms |
| Tracker ticks | 598 | 602 |
| rAF callbacks/s | 41.0 | 48.4 |
| P95 frame interval | 50.0 ms | 33.4 ms |
| Frame intervals >25 ms | 118 | 75 |
| Rainfall note tile paints | 48 | 36 |
| Rainfall grid tile paints | 6 | 6 |
| Rainfall canvas DOM insertions | 30 | 0 |
| Rainfall canvas DOM removals | 30 | 0 |
| Rainfall backing dimension writes | 0 | 0 |
| Gradient creations (all canvases) | 3,719 | 2,830 |
| DOM mutations (all) | 12,313 | 14,629 |
| Mounted sheet rows / inputs | 23 / 276 | 23 / 276 |

Note paints fell 25%, gradient creations fell 23.9%, and intervals >25 ms
fell 36.4%. Existing v53 was already retaining its pixel dimensions in this
steady scene; the new benefit is eliminating detach/reattach and reducing
repaints, not claiming a measured reduction in dimension writes from zero.
More animation frames and row recycling account for higher total DOM mutation
counts. The UI remains capped only by display/transport; no frame throttle.
A browser test also exercised Separate/Unified and comparison, with zero
horizontal overflow at 360 px. Synthetic regression crosses 100 alternating
2/3-tile windows: exactly three canvas allocations and three initial resizes,
no additional allocation or resize. All 21 tests pass.

## Single horizontal camera (v57)

The target-range tile transform and the animated lane transform previously
changed together. Even though their affine composition should agree, that
created two independently updated layers at every retarget. Each lane now
has a fixed pitch reference until an actual viewport or lane-layout change.
A retained raster maps into that reference once; an incoming raster uses
its own source projection but maps to the same reference. The lane's single
composited CSS transform maps that reference to the displayed pitch camera.

When the target changes, freeze the sampled in-flight camera as the inline
style *before* canceling the previous animation. An animation that has not
yet started therefore displays the old camera. At the end, commit the exact
final transform before canceling the filled effect. Axis labels and meter
positions use that same eased projection. No full-pool repaint, child
horizontal transform change, or new canvas allocation is required to pan;
stretched glyphs still use the existing one-tile quality-refresh budget.
The horizontal reference is reset only on true layout resize or view-mode
recreation. Reduced-motion users get an immediate camera change.

Real Chromium transform measurement at 240px lane width, with two retained
canvases and a third tile arriving during a zoom, then an interrupted pan:
- Immediate target change jump: 0 CSS px.
- Immediate retarget while moving: 0 CSS px.
- Matching pitch centers across old/new tiles: 0 CSS px spread.
- Largest measured error versus the eased mathematical projection:
  0.000361 CSS px (CSS matrix serialization precision).
- Final projection reached, compositor animation released, no active motion.
The regression also confirms the retained child transform did not change
when a target changed or a new tile arrived. For reproduction copy
`tools/rainfall-camera-probe.html` to `dist/qa-camera.html` in a temporary
preview; click Run continuity check. Remove it from production output.
The live tracker was also smoke-tested muted with Separate/Unified switching.

### Fixed-width Rainfall glyphs (Marble Run)
The affine bitmap scale introduced a visual defect: during strong pitch-range changes, a glyph could become a hairline or a wide slab, and adjacent tiles with different paint bases could show different widths. The new renderer retains the same smooth 220 ms camera timeline but projects each pitch center into screen space before drawing. Width is fixed by the lane geometry and trigger status (normally 12/18 CSS px; smaller on narrow lanes), not by camera zoom or tile history. Comparison outlines stay 12 px. The tile pool retains backing stores; each tile caches drawing geometry, alpha, colors, and vertical gradients, so a camera animation updates centers without recreating gradients. Static camera frames still reuse pixels without repainting. This trades compositor-only zoom for bounded redraw during active zoom, avoiding the distorted widths. A regression covers extreme camera scale changes, constant glyph widths, no canvas scaling, reuse of backing stores, and no static repaint.

### Optional pitch camera (Smooth / Snap / Full range)
The Rainfall pitch-view selector is browser-local (default Smooth). Snap cancels
any in-flight zoom, paints the new target once, and retains pixels until a tile,
style, range or viewport changes. Full range selects Unified and locks the shared axis to the effective
pitch domain −128…382 and skips automatic pitch-range fitting entirely, so
ordinary playback only scrolls retained tiles and paints newly needed tiles.
Returning to Separate selects Snap. Neither option changes the note width, sequence timing, audio, or vertical
follow-mode. OS reduced-motion preferences also disable animation.

## Resting panels (2026-12-25)

On a phone the note table, the scopes and Rainfall are stacked, so most of them are out of view. An
`IntersectionObserver` marks those as `resting`: the table stops following and mounting rows, Rainfall
stops drawing, and `content-visibility: hidden` drops their layers. Playback state keeps advancing. The
table catches up in one step when it returns (`restedRow`, `missedScroll`).

Measured in headless Chromium, 393 x 780, 4x CPU throttling, one looping pattern of Hat Lab v4 (1920 Hz):

| Looking at | Before | After |
| --- | --- | --- |
| Notes | 28 fps, 36 ms per frame | 59 fps, 14 ms |
| Rainfall | 35 to 40 fps, 27 ms | 52 fps, 19 ms |

About two thirds of a frame is the browser's own paint, layerize and commit work, not JavaScript.
Hiding the Rainfall tiles alone saved nothing measurable, so drawing them with WebGL would not help speed.
