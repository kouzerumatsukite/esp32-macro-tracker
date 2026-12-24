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
