# Shared macro components (project schema 2)

A macro is a slot descriptor rather than an indivisible register array. It
retains its name, color, rate divisor, loop bounds and release macro ID.
Its four component references are independent:

| Component | Data |
| --- | --- |
| Pitch | 256 pitch bytes and 256 ABS/REL flags (paired) |
| Duty | 256 bytes |
| Volume | 256 bytes |
| Noise | 256 bytes, or null for disabled |

Macros with more than 256 steps have longer lists. A list that several macros share is as long as the longest of them needs.

The editor's Components dialog links selected components to another macro
slot. Edits to an array are visible to every slot referencing it. Make unique
duplicates just that component; Make all unique detaches shared components.
The same-value arrays of old songs stay independent unless explicitly linked.
Loop/rate changes never affect shared arrays or other slots.

## Persistence and export

Schema 2 has the same top-level song, pattern, and metadata fields as schema 1.
It replaces inline macro arrays with `macroComponents` pools named
`pitch`, `duty`, `volume`, `noise`. Each macro has a `components` object with
zero-based indexes into those pools (noise may be null). Pitch entries are
objects with `pitches` and `relative`; all other entries are byte arrays.
A macro's index in the macro bank still determines trigger and release IDs.
Pools are generated from actual references, not value hashes; unused arrays
are omitted. Invalid pool references are rejected.

Autosave, saved projects, recovery and JSON export preserve the links. Import
accepts schema 1, which is normalized into the same runtime model. Legacy JSON
exports flatten shared arrays for old readers. Whole-bank export retains
links with schema 2 when needed; copying an individual macro gives an
independent copy. Duplicate macro is likewise independent by default.
Moving/swapping/deleting macro slots preserves the shared references of
remaining slots and remaps trigger/release/shortcut IDs. Undo/redo preserves
reference identity with structured clones.

The optional Shared C header uses const byte-array pointers inside TrackerMacro
and emits each shared component only once. The Legacy C header retains the
original inline-array layout. Existing bare-metal packed-player tooling reads
both project schemas through the web engine and retains its original packed
output format; the hardware ABI is not changed by this feature.
