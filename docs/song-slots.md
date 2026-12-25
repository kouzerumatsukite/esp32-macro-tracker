# Song slots: voices with their own sequence, and a groove per slot

A slot of the song order plays one pattern. Optionally, a slot can also

- let a voice take its column from **another pattern**, played once or looped until the slot ends (a *lane*);
- use **its own groove** instead of the song's.

The controls are in Song order → **Per voice**, closed by default. A project that uses none of this has no extra field and saves, plays and looks as before.

## Rules

- The slot's own pattern decides how many rows the slot lasts. A lane never changes the length of a slot.
- Every voice starts at row 0 of its lane when a slot begins. A lane lasts `loop ? loopend : rows.length` rows of its pattern.
- **Loop** starts the lane again at row 0. **Once** gives no more events after the lane's end. In both cases only events restart anything: a running macro keeps running, also from one slot to the next, exactly as with ordinary patterns.
- All voices share the row clock. A slot groove is indexed by the slot's row and starts at its first entry; the tempo remainder is carried on.
- Seeking pre-rolls the slots before it, lanes included, so it sounds like playing up to that point.
- Pattern mode ignores slots. It plays and shows the pattern itself.

## Data

`songSlots` runs parallel to `songOrder`. It is left out when no slot has settings.

```json
"songOrder": [0, 0, 3],
"songSlots": [
  null,
  {"lanes": [null, {"pattern": 1, "loop": true}, null, null], "groove": [9, 3]},
  {"groove": [4]}
]
```

`lanes` has one entry per voice, null for the slot's own pattern. A voice's sequence is simply its column in a pattern, so there is no second bank. Older versions of the tracker ignore the field and play each slot's own pattern.

## Editing

The table shows what the selected slot plays. Rows that repeat an earlier one are dimmed; editing one changes the original row, and with it all repeats. Rows after a Once lane has ended hold nothing and cannot be edited. Edits go to the pattern the cell comes from, so they are heard wherever that sequence is used. **used 3×** counts the slots that play this voice's column of the pattern, and **Make unique** copies the column to a new pattern for this slot only. Making a lane shorter only moves its end; no notes are lost.

Slot settings follow their slot through duplicate, copy, paste, move, insert and remove.

## Exports

The C header and the ESP8266/ESP32 player get every slot with lanes written out as an ordinary pattern (`flattenLanes`); equal slots share one. Slot grooves become `tracker_slot_row_frames(order index, row)` in the header, which is only there when used, and one word per order entry in the player.

Not included: a separate groove per voice. All voices still step rows together.

Tests: `tests/song-slots.mjs`, and the lanes fixture in `esp8266/tests/player.mjs`, which compares every tick with the tracker.
