# Huge macros and expert conversion

Normal manual editing keeps the classic 256-step and 256-macro limits.
In the Macros editor, **Advanced → Expert limits** unlocks up to 16,384 steps
per macro and 1,024 macros per bank. Increase Loop end to extend the register
arrays with their last value. Imported longer projects remain editable at their
existing sizes even if expert limits is off; turning it off never truncates them.
Macro IDs above FF use three hexadecimal digits (up to 3FF).

At 1920 Hz, 256 steps last about 133 ms. Longer macros allow more detailed
envelopes, phase-driven register changes and conversion of longer instrument
sequences. The FamiTracker plugin may advertise extra choices under **Expert
conversion**; the tracker sends only selected non-default choices to that
plugin, and can re-convert after import. Older plugins still receive the same
request shape. Availability and exact conversion behavior depend on the
installed plugin and its manifest.

## Independent memory and hardware limits

The per-macro and bank maxima do not imply that all 1,024 macros can have
16,384 steps and every column simultaneously. The web project is bounded
to 8 million materialized register values (including shared references when
expanded for import/export); oversized projects are rejected rather than
truncated. Undo uses a bounded snapshot budget, retaining at least one step.
The pitch overview allocates a viewport-sized canvas and scrolls through the
logical long macro, rather than allocating hundreds of thousands of pixels.

Small projects retain their previous schema and packed bytes. The C header
uses shared arrays when long stored lists cannot fit the legacy fixed-size
macro struct (even after shortening Loop end) and 16-bit sequence indices
when a bank exceeds 256 macros.

The chip's packed file format keeps validated ordinary version 2 and uses
version 3 for long macros or wide indices. The decoder streams register
curves without allocating arrays of macro steps on the chip. Physical capacity
is separate: ESP32 has a 96 KiB song area; optional ESP8266 scratch must be
explicitly reserved and may be considerably smaller than the 1 MiB maximum
playback file size. Default ESP8266 firmware remains built-in-only. Exact
chip loudness analysis stops at 4 million engine ticks; export rejects
oversized/overlong data explicitly. The editor's editable project export
remains available. Chip compression runs in a cancellable background worker.

Tests: `tests/huge-macros.mjs`, `tests/song-data.mjs`,
`esp8266/tests/player.mjs`, and `esp8266/tests/files.mjs`.
Native host comparison and bounded LittleFS tests do not establish actual
hardware performance or electrical behavior.
