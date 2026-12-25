# Audio buffer reuse

The 60 Hz tracker timing and 100 ms four-voice PCM chunks are unchanged.
The foreground lookahead starts at 250 ms (750 ms on touch devices) and doubles, up to 1.5 s,
after every underrun (`AudioCushion`); hidden playback keeps the existing
3-second lookahead. Each audition still uses its own clock and source
schedule (50 ms chunks).

## Lifecycle

- One pool per AudioContext, shared by song playback and independent
  auditions. Each lease is keyed by exact channel count and sample length.
- A one-shot AudioBufferSourceNode is still required per scheduled chunk.
  The underlying AudioBuffer is returned only in its actual ended callback,
  including on stop or truncate. Never overwrite a still-scheduled buffer.
- Pool retains at most 1 MiB of idle PCM payloads and 16 buffers per shape.
  Actively scheduled audio is separate and remains bounded by lookahead.
- A reusable Float32 scratch array per channel count is shared synchronously.
  copyToChannel copies samples into the leased AudioBuffer, without retaining
  getChannelData views that may be detached during Web Audio acquisition.
- Reuse chunk entry arrays, frame-record objects, and Float64 phase snapshots;
  trim queued edits in place. The engine's clock, PWM generation and
  transition semantics are not changed.

## Actual browser test (silent)

Cloud Chromium AudioContext at 44.1 kHz; four silent channels, 100 ms chunks,
250 ms lookahead, 6 ms pump, 10 s each. Zero gain and no music output.

| Metric | v54 | v55 |
| --- | ---: | ---: |
| Elapsed | 10,004 ms | 10,002 ms |
| Accepted tracker frames | 595 | 596 |
| AudioBufferSourceNode creations | 102 | 102 |
| AudioBuffer creations | 102 | 4 |
| Nominal PCM bytes requested by createBuffer | 7,197,120 | 282,240 |
| Reused AudioBuffers | 0 | 98 |
| Scratch allocations | n/a | 1 |
| Underruns | 0 | 0 |

96.1% fewer AudioBuffer creations and nominal allocated payload bytes.
This measures application-visible allocation calls, not the browser's
internal copies, process RSS, GC pauses or device audio performance.
The scratch buffer adds 70,560 bytes at 44.1 kHz (76,800 at 48 kHz).
After warm-up the usual foreground loop can reuse its four buffers; one-shot
source node allocation remains. No claim of complete GC elimination.

Regression suite covers sample-exact PCM/phase continuity at 22.05, 44.1,
and 48 kHz; buffer leases never shared by live sources, stop/restart,
truncation and seek state, fractional/partial chunk lengths, background
lookahead, 16 simultaneous previews, bounded idle storage and zero
underruns in the 10 s browser test. Audio oscillator mode is unchanged.
