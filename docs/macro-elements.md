# What a macro takes over

A trigger used to hand the whole voice to the new macro. Now a macro may take over only some **elements**: pitch (with fine), duty, volume, noise, pan, phase. In the Macros tab they are the row *Takes over*. Lit: this macro takes it. Dark: it goes on as the macro before had it.

Example: M00 is an arpeggio, M01 a swell with only *Volume* lit.

```
00  C-4 M00    the arpeggio
04  ... M01    a swell; the arpeggio goes on at the step where it is
08  G-4 M01    the swell again, on a new note; the arpeggio does not start over
0C  ===        the key goes up
```

- Each element keeps its own place: the step, loop, rate and release of the macro it came from. A voice can have several macros running below the newest one. A macro that has nothing left is gone.
- The note belongs to the voice. A new note moves the pitch even if the macro leaves the pitch alone.
- When nothing sounds (at the start, or after a cut), a macro takes over everything. So it always makes a sound alone.
- REL steps start from what sounded at the trigger, whichever macros that came from.
- *Reset phase* counts only if the macro takes the phase.

## When the key goes up

Every element goes to the release of **its own** macro: the one inside, or else its release macro, once. What has neither goes on as it was. Only the volume does not: without a release it is cut, and then the voice is silent. To hear it ring on after `===`, give the macro that has the volume a release that holds.

The same rule serves ordinary macros. They have all elements, the volume too, so without a release they fall silent as before.

## In files and on the chip

`keeps` in a macro lists the elements it does **not** take, for example `"keeps": ["pitch", "duty"]`. Without it the macro takes all, so older songs are what they were.

Players do not know layers. `withoutKeys` writes them out when a song is packed: what several macros sound like together from a trigger on becomes one macro with one step per tick, up to where it repeats. If the lengths of the loops have little in common (say 7, 11 and 13 steps) this gets long, and beyond 16,384 steps the export says which macros they are. If a song comes round and never meets the same state again within 24 rounds, the last round is repeated.

`tests/macro-elements.mjs` has the rules one by one; `tests/key-cells.mjs` compares random songs with what is written for the chip.
