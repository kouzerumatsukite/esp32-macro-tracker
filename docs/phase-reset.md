# Reset phase on trigger

Macros tab → **Advanced** → **Reset phase on trigger**. Off by default, one setting per macro.

Normally a voice's wave never restarts: a new note goes on from wherever the wave was. Two voices that play the same note therefore start at unrelated points, and together they can be louder, quieter or nearly silent. With the setting on, every trigger of the macro starts the wave at phase 0, so two voices with the same note and macro on the same row match exactly for as long as their pitches move alike.

- A trigger that hits a voice which is still sounding makes the wave jump, which can click. That is why it is off by default.
- Cells with only a pitch or only a volume are not triggers and never reset the phase. The noise generator is never reset either.
- For live notes, the release macro follows its own setting.
- Stored as `"resetPhase": true` in the macro, and left out when off. The C header then has a `reset_phase` field in `TrackerMacro`; the chip player keeps it as bit 8 of the packed rate divisor.
