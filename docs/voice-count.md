# Configurable voice count

Choose **Voices** in Song order (1–16). New projects still start with four
voices; existing projects without a voiceCount field infer the number of
columns from their first row (historically four). All pattern rows must have
the same voice count. Expansion appends Continue cells; shrinking populated
lanes asks for confirmation and is undoable. The C export stores TRACKER_VOICES
and uses uint8_t masks through eight voices, uint16_t masks from nine to
sixteen. Sequence data remains two bytes per trigger plus separate volume
and pitch/trigger masks. Voice 16 occupies bit 15.

Browser audio uses a channel splitter with one output per active voice.
The independent keyboard preview remains polyphonic and is not counted in
the song voice count. Four or fewer voices preserve original gain; above
four, each voice bus is multiplied by 4 / voiceCount for headroom. This applies
equally to buffered PCM and oscillator playback. Firmware must provide a
software mixer (for example I²S PCM) when the number of independent pitches
exceeds hardware PWM timer capacity; this change is a tracker and C-data
export, not a firmware driver implementation.

The sequence spreadsheet and separate Rainfall use horizontal scrolling
for more than four voices. Unified Rainfall uses a single shared pitch
axis and a scrollable meter list, so all voices remain accessible.
