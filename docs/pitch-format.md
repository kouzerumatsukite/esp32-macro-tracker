# Macro pitch encoding

| Field | Representation | Range |
| --- | --- | --- |
| Sequence base | unsigned byte | 0…255 |
| ABS macro | unsigned byte | 0…255 |
| REL macro | signed two's-complement byte | −128…127 |
| Effective pitch | signed 16-bit (firmware), number (web) | −128…382 |

Four pitch units equal one semitone. ABS takes its stored byte without
transposition; REL sign-extends the stored byte before adding it to the base.
For example, base 0 plus byte 0x80 yields −128; base 255 plus 0x7F yields 382.
The same calculation applies in song playback, previews, held auditions and
one-shot releases. The frequency projection uses the effective pitch directly.

JSON schema 1 and the C byte arrays remain compatible with earlier files:
negative relative offsets are stored as two's-complement bytes. The importer
also accepts explicit −128…−1 values for REL, normalizing them to bytes; the
editor accepts only −128…127 for REL and 0…255 for ABS. Existing song data is
unchanged, but previously wrapped out-of-range effective pitches now stay in
their true octave. The export includes portable `tracker_effective_pitch()`
returning `int16_t`, without altering the layout of the macro struct.

Rainfall auto-fits the actual extended domain, including lanes whose pitches
are all negative or all above 255. Registers and labels use the corresponding
octave, with correct quarter-step labels below zero.

Validation: exhaustive 65,536 base/byte pairs in both ABS and REL, both
endpoints through playback and audition release, signed input/import,
negative-note labels, separate/unified ranges, JSON round trip, and a compiled
C99 export check over all pairs.

Browser smoke test (muted): Rainfall Lab preview base 255 / REL +127
displays B8+2; base 0 / REL −128 displays E-2. Invalid REL +128 is rejected,
and the prior −128 entry is retained.
