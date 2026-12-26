# Engine clock and macro rate
The saved project field `timingHz` accepts 12–1920 Hz with millihertz (0.001 Hz) precision (default 60).
Each sequence frame means one engine tick. At tempo 150, Speed is exactly
frames per row (1–256); at other tempos the existing fractional row accumulator gives
`row_frames = max(1, speed * 150 / tempo)` on average. Thus the rate of rows
per second is engine Hz divided by the actual average row length. Changing
engine Hz changes the wall-clock duration, not the stored notes or frame counts.

Each macro has an optional `rate` (1, 0.5, 0.25, 0.125, 0.0625, or 0.03125); old files without
it load as 1. Divide the engine tick by 1, 2, 4, 8, 16 or 32 respectively. At 480 Hz
this gives 480/240/120/60/30/15 macro steps/s. At 60 Hz it gives 60/30/15/7.5/3.75/1.875. At 1920 Hz it gives 1920/960/480/240/120/60. A full-rate 256-step macro lasts 133.33 ms at 1920 Hz; at ÷32 it lasts 4.267 s. Macros can be longer, up to 16,384 steps ([huge-macros.md](huge-macros.md)).
No macro requests an extra interrupt. On trigger, emit step zero immediately
then hold for its divisor. Base pitch/inline volume updates are immediate
and do not reset divider state. The release macro has its own divider and
runs once. Song-order and seek pre-roll carry the divider phase.

The Macro editor remains one row per stored macro step, independent of the
divider; sequence Rainfall and keyboard audition reflect the real tick clock.
Buffered PCM schedules cumulative sample boundaries
`floor(tick * sample_rate / timingHz)`, with ~100 ms chunks and bounded
lookahead. Above 60 Hz the interface uses buffered PCM even if the user's
previous oscillator-mode preference was selected: the JS oscillator update
timer cannot guarantee every >60 Hz event. Oscillator mode remains available
at the lower rates; existing songs and examples are unchanged.

C exports contain `TRACKER_HZ`, exact integer `TRACKER_HZ_MILLI` / `TRACKER_HZ_SCALE`, `TRACKER_TEMPO`, `TRACKER_FRAMES_PER_ROW`,
a per-macro `rate_divisor`, and a clock helper. Firmware can use a single
engine interrupt at TRACKER_HZ and decrement/advance the divider independently
of the row clock. Use at least a 16-bit row-frame count: 256 frames at tempo 150 or up to 1200 at tempo 32. The hardware can round its timer reload or preserve the remainder across ticks for exact average cadence. See tests/engine-rate.mjs for legacy import, exact held
steps, release, retrigger, seek parity, and sample-boundary tests.
