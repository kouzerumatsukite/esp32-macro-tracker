# Release, cut, and cells with only a macro

## A release inside the macro

A macro may have steps behind its loop: its release.

```
00  attack
03  loop        ↺ while the key is held
08  release     the key goes up: the macro comes here at once, from any step
0C  its loop    ↺ for example one step of volume 0
```

- **+ Release** in the editor adds one: everything goes on as it was, and the volume fades to 0 in a quarter of a second. *Release loop* and *Release end* set where it goes round. **− Release** takes it away.
- When the loop end moves, the release moves along as it is.
- REL steps in a release start from what sounded when the key went up, so one fade fits every note, also in the middle of the attack. Pitch is relative to the note as always.
- The release starts at its first step right away. It does not wait for the loop, and it does not reset the phase.
- A release that does not end in silence sounds on until something else starts. Live keys end it after five seconds.

In a project file: `releaseend` (exclusive) and `releaseloop`. The release begins at `loopend`, so macros without these fields are what they always were.

## Cells

| Cell | Key | |
| --- | --- | --- |
| `C-4` and a macro | | The note starts with that macro |
| `C-4` alone | | The pitch of what sounds changes. If nothing sounds yet, the voice remembers it |
| A macro alone | | The macro starts on the pitch that the voice has, or on C-4 if it never had one |
| `===` | `\` | The key goes up. The macro plays its own release, or else its release macro, once, or else there is silence |
| `---` | `-` | Silence at once. A REL macro that follows starts from silence |

A macro can also take over only some things and leave the others running, and then each goes to its own release: see [What a macro takes over](macro-elements.md).

`===` and `---` may set the volume as well. In a project file they are `{"base": null, "macro": null, "key": "off"}` and `"cut"`, and `[row, voice, "off"]` in the compact form.

## For the chip

The player does not know these cells. `withoutKeys` in `dist/key-cells.mjs` writes them out when a song is packed: each release becomes a macro of its own, and each cell an ordinary trigger, because it is known what sounds there. Where a pattern begins with a key cell that means something else the next time, the pattern is written twice, and so is a loop that comes round with other notes sounding. So songs with releases play on every player there is. C headers, the ESP32Synth header and Legacy JSON use the same function.

`tests/key-cells.mjs` plays random songs both ways and compares them tick by tick.
