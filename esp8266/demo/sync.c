#include "sync.h"
#include "macros.h"
static uint32_t last[MAX_VOICES], triggers, blocks, order, rows_before;
static uint32_t rows_in(const Song *song, uint32_t i) { return (song->patterns[song->order[i]] >> 24) + 1u; }
void sync_start(Sync *s) {
  for (uint32_t i = 0; i < MAX_VOICES; ++i) last[i] = 0;
  triggers = blocks = order = rows_before = 0;
  s->ms = s->row256 = 0; s->lead = 0;
  for (uint32_t h = 0; h < HITS; ++h) { s->since[h] = 9999; s->loud[h] = 0; }
  for (uint32_t i = 0; i < 16u; ++i) { s->voice_since[i] = 9999; s->voice_loud[i] = 0; }
}
void sync_note(Sync *s, const Player *p) {
  const uint32_t new_notes = p->triggers != triggers;
  triggers = p->triggers;
  s->ms = ++blocks * 9984u / 1000u;
  for (uint32_t h = 0; h < HITS; ++h) { s->loud[h] = 0; s->since[h] = s->since[h] < 9990u ? (uint16_t)(s->since[h] + 10u) : 9999u; }
  for (uint32_t i = 0; i < p->voices; ++i) {
    const Voice *v = &p->v[i];
    s->voice_loud[i] = v->macro ? v->volume : 0;
    s->voice_since[i] = s->voice_since[i] < 9990u ? (uint16_t)(s->voice_since[i] + 10u) : 9999u;
    if (new_notes && last[i] != v->macro) s->voice_since[i] = 0;
    const uint32_t kind = v->macro ? macro_kind[v->macro - 1u] : HITS;
    if (kind < HITS) {
      if (v->volume > s->loud[kind]) s->loud[kind] = v->volume;
      if (kind == HIT_LEAD) s->lead = v->pitch;
      if (new_notes && (last[i] != v->macro || v->volume > 200u)) s->since[kind] = 0;
    }
    last[i] = v->macro;
  }
  while (order < (p->ended ? p->order_count : p->order_index)) rows_before += rows_in(p->song, order++);
  s->row256 = p->ended ? rows_before * 256u : (rows_before + p->row) * 256u + p->frame_in_row * 256u / (p->row_frames ? p->row_frames : 1u);
}
