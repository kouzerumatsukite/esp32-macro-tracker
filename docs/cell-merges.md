# Merged cells

Select several rows of a voice and press **Merge**: they become one big cell. It is a way to look at and edit long notes and empty space. Steps are still counted one by one, the groove runs on, and nothing you hear changes.

## Selecting

- Drag over cells, or click one and Shift + click another.
- Shift + arrows from the focused cell. Escape goes back to one cell.
- On a touch screen, hold a finger still for a moment, then drag. A quick swipe scrolls as usual.
- Drag over the **step numbers** to select whole rows, all voices at once.

The size is shown next to the button, as rows × voices. Ctrl + C copies the block in the format that the table can paste, Delete clears it (in Edit mode).

## Merging

Each voice in the selection gets a merged cell of its own. If there are notes below the first row, the tracker asks:

- **Merge between notes**: every note is merged with the empty rows after it. Nothing is lost. Select a whole pattern and use this to fold it at once.
- **One cell**: each voice keeps its first note and the others are removed, like in a spreadsheet. If the first row is empty, that note moves to the top, so it plays earlier. The question says how many notes move and how many are removed.

Arrow keys and note entry treat a merged cell as one. Merge again (**Unmerge**) to split it. A selection that touches a merged cell takes it in as a whole.

## Data

```json
{"name": "A", "loop": true, "loopstart": 0, "loopend": 16, "merges": [[0, 0, 4], [3, 1, 13]], "rows": [...]}
```

Each entry is `[row, voice, rows]`. The list is left out when it is empty. Covered rows hold no events. If something puts one there (a paste, an older tracker, another tool), the event stays and the merge ends before it. Merges belong to the pattern and voice, so a voice sequence that is used or looped in several slots shows them everywhere. Exports do not contain them.

Tests: `tests/cell-merges.mjs`.
