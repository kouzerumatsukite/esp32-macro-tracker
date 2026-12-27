# ESP32Synth export

Choose **Export → ESP32Synth header** to download `<song>_esp32synth.h`. No SDK or library dependency is added to the tracker itself, and the editable song is unchanged. The generated header contains the packed native song, the MIT portable player, and a small adapter for [ESP32Synth 2.6.1](https://github.com/danilogcrf2-oss/ESP32Synth/tree/e9df78308008922310b09f0c308d986884ee1021).

## Arduino sketch

Install ESP32Synth separately, place the exported header next to the sketch and configure a **48 kHz** output. For example, with an external stereo I²S DAC on a classic ESP32 (change pins for your board):

```cpp
#include <ESP32Synth.h>
#include "my-song_esp32synth.h"
ESP32Synth synth;

void setup() {
  Serial.begin(115200);
  if (!synth.begin(4, 15, 2, I2S_32BIT)) return; // BCLK, WS, DATA
  if (!MacroTrackerSong::attach(synth, 0, 0)) {
    Serial.println("Requires 48 kHz and a free synth voice/bus");
  }
}
void loop() { delay(100); }
```

The adapter uses one idle ESP32Synth custom-wave voice (first argument after `synth`) and routes it to the chosen bus (last argument). The native tracker voices are mixed by the portable player and delivered as a stereo signal, or averaged if the library is compiled in mono mode. Other synth voices and bus FX can still be used. The song source owns its own pitch, envelopes, volume and pan, so do not use the synth's per-voice modulation setters to alter the internal tracker voices. Use the synth's master or bus gain for the source mix. Include one generated song header in one translation unit; call `attach` once from setup, not during ongoing playback. It will render the full order once and then contribute silence, regardless of the editor's loop and selection settings. A different sample rate is rejected rather than silently played off-pitch. The exported header is not an ESP32Synth `Instrument` bank or MIDI file, and individual tracker macros cannot be edited through ESP32Synth's instrument API.

The portable C core retains variable-length grooves, voice-lane overrides, macro divisors, relative/absolute pitch and phase, the PWM AND LFSR gate, and stereo mixer. Packed song data is identical to the tracker chip packer; there is no PCM or per-tick expanded event dump. The custom callback splits arbitrary audio blocks into bounded native-player chunks and uses cumulative sample boundaries. The API has been checked against the linked ESP32Synth source; host tests use a matching callback harness, not a physical board test.

When the portable player changes, run `node tools/update-esp32synth-core.mjs` to regenerate its browser export template. Tests check this source stays in sync.
