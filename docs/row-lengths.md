# Row lengths: the Steps column and advanced tempo

Two buttons beside **Edit mode**, each off by default and remembered by the browser:

- **Steps** shows a column before the row numbers with how many steps each row lasts. A step is one tick (frame) of the engine clock, and a macro at rate ×1 plays one of its steps in each.
- **Advanced tempo** gives every row the height of its length and lets you drag it.

## The Steps column

- **Dim** numbers come from the groove (the slot's own groove if it has one, otherwise the song's).
- **Bright** numbers were set for that row. They win over any groove.

In Edit mode, or with Advanced tempo on, click a number and type 1–9999. Enter or Down goes to the next row, Up or Shift+Enter to the previous one, Escape cancels. An empty value, Delete or `-` gives the row back to the groove. A pasted column fills the rows below; its empty lines mean the groove. Numbers separated by spaces work as well.

What it is for:

- **Tempo**: speed up, slow down or stop for a moment anywhere in a pattern, without another pattern or slot.
- **Empty space**: a note followed by 15 empty rows can be one row that lasts 16 times as long. The sound is identical, also at tempos that do not divide evenly.

## Advanced tempo, and zoom

With **Advanced tempo** on, drag the line under a number in Rows or Steps to make its row longer or shorter, like resizing rows in a spreadsheet. Select several rows by their row numbers first to give all of them the same length. Escape cancels a drag, and a double-click on the edge gives the rows back to the groove. One drag is one undo step. With the button off, rows have equal heights and cannot be dragged; their lengths still apply.

The Rainfall uses the same heights, so both stay lined up. An average row of the song's groove keeps the normal height, so slots with another groove look faster or slower too. Only rows below 4 or above 2000 pixels are not to scale.

The slider under the table zooms rows from 35 to 400 %, with equal rows as well. Ctrl + scroll wheel over the table or the Rainfall (or a trackpad pinch) does the same and keeps the row under the pointer in place. The percentage goes back to 100 %.

A row that is lower than its text cuts the text off at the grid lines. In a high row the text stays at the top, where the row starts.

All of these settings belong to the browser, not to the song. The macro table is not affected: its rows are steps, not time.

For developers: `dist/row-scale.mjs` maps rows to pixels and back, through song loops, for the table (`tableScale`), the Rainfall (`chartScale`) and its tiles. With equal rows at 100 % the old fixed-height path is used unchanged. Tests: `tests/row-scale.mjs`.

## Data

A pattern has an optional list `frames` (the steps of its rows), one entry per row, `null` = the groove. Nulls at the end are left out, and a pattern without own lengths has no such field, so other projects are saved exactly as before.

```json
{"name": "Intro", "loop": true, "loopstart": 0, "loopend": 4, "frames": [null, 64, null, 32], "rows": [...]}
```

Older versions of the tracker ignore the list and play the groove.

- Tempo scales these rows like all others.
- All voices share the row clock. In a slot with voice lanes, the slot's own pattern decides the lengths; the `frames` of a lane's pattern are not used there.
- A row's groove value still follows its row number: setting one row does not shift the groove of the rows after it.

## Exports

A slot with such rows is written out as a list of one length per row, in the same place as slot grooves: `tracker_slot_row_frames(order index, row)` in the C header (`uint16_t` when a row is longer than 256 frames) and the slot groove words of the ESP8266/ESP32 player (bit 23 = two bytes per row).

Tests: `tests/row-frames.mjs`, and the row length fixture in `esp8266/tests/player.mjs`.

## Folded songs

`dist/fold-rows.mjs` turns empty rows into the length of the row before them, without changing what plays. Marble Run and both editions of the Overture for a Small Fox are written on a very fine grid because their tempo moves all the time. Their source files stay as they are, and are folded when loaded: 24,978 rows become 7,009. What is still empty after that is there for another voice, so each note is [merged](cell-merges.md) with the empty rows after it. `tests/fold-rows.mjs` compares every tick with the original. Songs with voice sequences or slot grooves are refused.
