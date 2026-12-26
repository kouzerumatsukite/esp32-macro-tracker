#include "player.h"

// ---- Song clock (mirrors advance() in dist/engine.mjs) ---------------------------------------

static void open_order_entry(Player *p) {
  const uint32_t pattern = p->song->patterns[p->song->order[p->order_index]];
  p->note_at = pattern & 0xFFFFFFu;
  p->borrowed = 0;
  p->rows_left = (pattern >> 24) + 1u;
  p->empty_rows = 0;
  p->row = 0;
  p->groove = p->song->groove;
  p->groove_count = p->song->groove_count & 65535u;
  p->groove_wide = p->song->groove_count >> 16;
  const uint32_t own = p->song->slot_grooves ? p->song->slot_grooves[p->order_index] : 0;
  if (own) {
    p->groove = p->song->data + (own & 0x7FFFFFu) - 1;
    p->groove_wide = own >> 23 & 1u;
    p->groove_count = (own >> 24) + 1u;
  }
}

void player_volume(Player *p, uint32_t percent) {
  p->unit = (int32_t)(p->song->unit * percent / 100u);
  const uint32_t *mix = p->song->mix;
  for (uint32_t i = 0; i < p->song->voices; ++i) {
    const uint32_t unit = mix ? (uint32_t)((uint64_t)(uint32_t)p->unit * (mix[i] & 65535u) >> 8) : (uint32_t)p->unit;
    p->v[i].unit = unit > (1u << 27) / 256u ? (1 << 27) / 256 : (int32_t)unit;      // what render_voice() can hold
  }
}

void player_start(Player *p, const Song *song, uint32_t rate_num, uint32_t rate_den, uint32_t volume_percent) {
  for (uint32_t *w = (uint32_t *)p; w < (uint32_t *)(p + 1); ++w) *w = 0;
  p->song = song;
  p->voices = song->voices;
  p->frames_per_row = song->frames_per_row;
  p->tempo = song->tempo;
  p->order_count = song->order_count;
  // tick = rate * 1000 / hz_milli samples; keep the remainder so long songs never drift
  const uint32_t hz = song->hz_milli;
  const uint64_t num = (uint64_t)rate_num * 1000u;
  p->hz_milli = hz * rate_den;                // up to 1 920 000 * rate_den
  p->tick_samples = (uint32_t)(num / p->hz_milli);
  p->tick_rem = (uint32_t)(num % p->hz_milli);
  player_volume(p, volume_percent);
  for (uint32_t i = 0; i < MAX_VOICES; ++i) {
    p->v[i].inline_volume = 15;
    p->v[i].duty = 128;
    p->v[i].level = 255;
    p->v[i].lfsr = (uint16_t)(0x7fffu ^ i);
    p->v[i].osc_pitch = PITCH_MIN - 1;
    if (song->mix && i < song->voices) p->v[i].mix_pan = (int8_t)(song->mix[i] >> 16);
  }
  open_order_entry(p);
}

// Tempo 150 = exactly frames_per_row ticks; others spread the fraction over whole ticks.
static HOT uint32_t next_row_frames(Player *p) {
  uint32_t speed = p->frames_per_row;
  if (p->groove_count && !p->ended) {
    const uint32_t i = p->row % p->groove_count;
    speed = p->groove_wide ? (p->groove[i >> 1] >> ((i & 1u) * 16u) & 65535u) + 1u
                           : (p->groove[i >> 2] >> ((i & 3u) * 8u) & 255u) + 1u;
  }
  const uint32_t ideal = speed * 150u;
  if (ideal <= p->tempo) { p->tempo_debt = 0; return 1; }
  if (p->tempo == 150u) return speed;
  uint32_t frames = (ideal - p->tempo_debt + p->tempo - 1u) / p->tempo;
  if (frames < 1u) frames = 1u;
  p->tempo_debt += frames * p->tempo - ideal;
  return frames;
}

// ---- Song data (written by dist/squeeze.mjs) ------------------------------------------------

// Flash only gives whole words.
static inline uint32_t byte_at(const uint32_t *bytes, uint32_t at) { return bytes[at >> 2] >> ((at & 3u) * 8u) & 255u; }

enum {CODE_RAMP = 1, CODE_DELTA = 1, CODE_PLAIN = 8, CODE_RAW = 16, CODE_SMALL = 17, CODE_TABLE = 30, CODE_END = 31};
// SMALL segments: bits per step | (16 + lowest change) << 3, a byte each.
static const uint32_t small_steps[4] FLASH = {0x6A7A7279u, 0x81444B63u, 0x056B8382u, 0x00000071u};

// The next step of a column that changes.
static HOT void curve_step(const uint32_t *bytes, Voice *v, uint32_t column) {
  Curve *c = &v->curve[column];
  if (!c->left) {
    const uint32_t start = c->at, head = byte_at(bytes, c->at++), code = head >> 3, length = head & 7u;
    if (code == CODE_END) {
      if (!length) { v->moving &= (uint8_t)~(1u << column); return; }          // stays as it is
      c->value = (uint8_t)byte_at(bytes, c->at);
      c->at = start - (byte_at(bytes, c->at + 1u) | (length == 2u ? byte_at(bytes, c->at + 2u) << 8 : 0u));
      goto done;
    }
    c->left = (uint16_t)(length ? 1u << (length - 1u) : byte_at(bytes, c->at++) + 1u);
    c->bit = c->bits = c->low = c->plain = 0;
    if (code >= CODE_SMALL) {
      const uint32_t s = byte_at(small_steps, code - CODE_SMALL);
      c->bits = s & 7u;
      c->low = (uint8_t)((s >> 3) - 16u);
    } else if (code == CODE_RAW) c->bits = 8, c->plain = 1;
    else if (code) {
      c->low = (uint8_t)byte_at(bytes, c->at++);
      if (code > CODE_PLAIN) c->bits = (uint8_t)(code - CODE_PLAIN), c->plain = 1;
      else c->bits = (uint8_t)(code - CODE_DELTA);
    }
  }
  uint32_t n = c->low;
  if (c->bits) {
    const uint32_t shift = (c->at & 3u) * 8u + c->bit;
    uint32_t w = bytes[c->at >> 2] >> shift;
    if (shift + c->bits > 32u) w |= bytes[(c->at >> 2) + 1u] << (32u - shift);
    n += w & ((1u << c->bits) - 1u);
    const uint32_t bit = c->bit + c->bits;
    c->at += bit >> 3;
    c->bit = bit & 7u;
  }
  c->value = (uint8_t)(c->plain ? n : c->value + n);
  if (!--c->left && c->bit) ++c->at;                                            // segments end on whole bytes
done:
  v->now.is[column] = c->table ? (uint8_t)byte_at(bytes, c->table + c->value) : c->value;
}

static HOT void start_macro(const Song *song, Voice *v, uint32_t number) {
  const uint32_t *bytes = song->bytes;
  uint32_t at = song->macros[number >> 1] >> ((number & 1u) * 16u) & 65535u;
  const uint32_t head = byte_at(bytes, at), present = byte_at(bytes, at + 1u);
  v->macro = number + 1u;
  v->divisor = (uint8_t)(1u << (head & 7u));
  if (head & 8u) v->phase = 0;
  v->moving = (uint8_t)byte_at(bytes, at + 2u);
  v->hold = 0;
  at += 3u;
  v->now.words[0] = 0xFF800001u;                         // pitch is REL and 0, duty 128, volume 255
  v->now.words[1] = 0;
  for (uint32_t column = 0; column < COLUMNS; ++column) {
    if (!(present >> column & 1u)) continue;
    if (!(v->moving >> column & 1u)) { v->now.is[column] = (uint8_t)byte_at(bytes, at++); continue; }
    Curve *c = &v->curve[column];
    c->at = song->curves_at + (byte_at(bytes, at) | byte_at(bytes, at + 1u) << 8);
    at += 2u;
    if (song->wide) c->at += byte_at(bytes, at++) << 16;
    c->left = 0;
    c->table = 0;
    c->value = (uint8_t)byte_at(bytes, c->at++);
    if (byte_at(bytes, c->at) >> 3 == CODE_TABLE) {
      c->table = c->at + 2u;
      c->at = c->table + byte_at(bytes, c->at + 1u);
      v->now.is[column] = (uint8_t)byte_at(bytes, c->table + c->value);
    } else v->now.is[column] = c->value;
  }
}

enum {TRIGGER_ALL, TRIGGER, AGAIN_BASE_VOLUME, AGAIN_BASE, AGAIN, BASE_ONLY, VOLUME_ONLY, OTHER, LONG_REST = 30, BORROW = 31};
static HOT uint32_t next_note(Player *p) {
  const uint32_t *bytes = p->song->bytes;
  for (;;) {
    if (p->borrowed && !p->borrow_left--) { p->borrowed = 0; p->note_at = p->return_at; }
    const uint32_t head = byte_at(bytes, p->note_at++);
    if (head != (OTHER << 5 | BORROW)) return head;
    const uint32_t at = p->note_at;
    p->return_at = at + 3u;
    p->borrow_left = byte_at(bytes, at + 2u) + 1u;
    p->borrowed = 1;
    p->note_at = p->song->notes_at + (byte_at(bytes, at) | byte_at(bytes, at + 1u) << 8);
  }
}

static HOT void next_row(Player *p) {
  p->frame_in_row = 0;
  if (p->ended) { p->row_frames = next_row_frames(p); return; }
  if (!p->rows_left) {
    if (++p->order_index >= p->order_count) { p->ended = 1; p->row_frames=next_row_frames(p); return; }
    open_order_entry(p);
  } else if (p->tick) ++p->row;
  p->row_frames = next_row_frames(p);
  --p->rows_left;
  if (p->empty_rows) { --p->empty_rows; return; }
  const uint32_t *bytes = p->song->bytes;
  uint32_t head;
  do {
    head = next_note(p);
    const uint32_t kind = head >> 5;
    if (kind == OTHER) {
      p->empty_rows = (head & 31u) == LONG_REST ? byte_at(bytes, p->note_at++) : (head & 31u) - 1u;
      return;
    }
    Voice *v = &p->v[head & 15u];
    uint32_t number = v->macro - 1u, base = v->base;
    if (kind <= TRIGGER) {
      number = byte_at(bytes, p->note_at++);
      if (p->song->wide) number |= byte_at(bytes, p->note_at++) << 8;
    }
    if (kind != AGAIN && kind != VOLUME_ONLY) base = byte_at(bytes, p->note_at++);
    if (kind == TRIGGER_ALL || kind == AGAIN_BASE_VOLUME || kind == VOLUME_ONLY) v->inline_volume = (uint8_t)byte_at(bytes, p->note_at++);
    if (kind <= AGAIN) {
      v->from_duty = v->duty; v->from_level = v->level; v->from_noise = v->noise_freq; v->from_pan = v->pan; v->from_fine = v->fine;
      start_macro(p->song, v, number);
      v->struck = 1;
      ++p->triggers;
    }
    if (v->macro) v->base = (uint8_t)base;
  } while (!(head & 16u));
}

// One line of falling notes: louder is wider, and a new note has a wide head.
uint32_t rain_wide;
static HOT void draw_voice(Player *p, Voice *v) {
  if (!v->duty || (v->duty == 255u && !v->noise_freq) || !v->volume) return;
  const int32_t width = 1 + ((v->volume + 24) >> 6) + (v->struck ? 2 : 0), pitch = v->pitch;
  int32_t x = (rain_wide ? (pitch - PITCH_MIN) / 4 : pitch / 2) - width / 2;
  if (x < 0) x = 0;
  if (x > 128 - width) x = 128 - width;
  for (const int32_t end = x + width; x < end; ++x) p->rain[x >> 5] |= 0x80000000u >> (x & 31);
  v->struck = 0;
}
void player_rain(Player *p, uint32_t *row) {
  // No engine tick since the last line: whatever sounded then still does.
  if (p->rain_tick == p->tick) for (uint32_t i = 0; i < p->voices; ++i) if (p->v[i].macro) draw_voice(p, &p->v[i]);
  p->rain_tick = p->tick;
  for (uint32_t w = 0; w < 4u; ++w) { row[w] = p->rain[w]; p->rain[w] = 0; }
}

// A value from before the trigger plus a signed byte.
static HOT uint32_t change(uint32_t from, uint32_t byte) {
  const int32_t value = (int32_t)from + (int8_t)byte;
  return (uint32_t)(value < 0 ? 0 : value > 255 ? 255 : value);
}

HOT void player_tick(Player *p) {
  if (!p->row_frames || p->frame_in_row >= p->row_frames) next_row(p);
  ++p->frame_in_row;
  ++p->tick;
  for (uint32_t i = 0; i < p->voices; ++i) {
    Voice *v = &p->v[i];
    if (!v->macro) continue;
    const uint8_t *now = v->now.is;
    const uint32_t flags = now[COL_FLAGS];
    int32_t pitch = flags & 1u ? (int32_t)v->base + (int8_t)now[COL_PITCH] : now[COL_PITCH];
    uint32_t duty = now[COL_DUTY], level = now[COL_VOLUME], noise = 0;
    int32_t pan = (int8_t)now[COL_PAN], fine = (int8_t)now[COL_FINE];
    if (flags & 8u) {
      noise = now[COL_NOISE] + 1u;
      if (flags & 16u) {                               // REL: a change of the noise there was, if any
        const int32_t next = v->from_noise + (int8_t)now[COL_NOISE];
        noise = !v->from_noise ? 0 : next < 1 ? 1 : next > 256 ? 256 : (uint32_t)next;
      }
    }
    if (flags & 2u) duty = change(v->from_duty, duty);
    if (flags & 4u) level = (2u * v->from_level * level + 255u) / 510u;
    if (flags & 32u) pan += v->from_pan;
    if (pan > 127) pan = 127;
    if (pan < -127) pan = -127;
    if (flags & 128u) { fine += v->from_fine; if (fine > 127) fine = 127; if (fine < -128) fine = -128; }
    if (!v->hold) {
      if (flags & 64u) v->phase = 0;
      v->phase += (uint32_t)now[COL_PHASE] << 24;
    }
    v->pitch = (int16_t)pitch;
    v->duty = (uint8_t)duty;
    v->level = (uint8_t)level;
    v->noise_freq = (uint16_t)noise;
    v->pan = (int8_t)pan;
    if (v->mix_pan) { pan += v->mix_pan; if (pan > 127) pan = 127; if (pan < -127) pan = -127; }
    v->side = (int8_t)pan;
    v->fine = (int8_t)fine;
    // round(volume * inline / 15)
    const uint32_t vi = level * v->inline_volume;
    v->volume = v->inline_volume == 15u ? (uint8_t)level : (uint8_t)((vi * 2u + 15u) * 34953u >> 20);
    draw_voice(p, v);
    if (++v->hold >= v->divisor) {
      v->hold = 0;
      for (uint32_t moving = v->moving; moving; moving &= moving - 1u) curve_step(p->song->bytes, v, (uint32_t)__builtin_ctz(moving));
    }
  }
}

// ---- Voices (the same band-limited PWM as PwmRenderer in dist/audio-buffer.mjs) ---------------

#if SIDES == 1
// One output: a panned voice is the average of its two sides.
static HOT uint32_t height(const Voice *v, int32_t unit) {
  const uint32_t amp = (uint32_t)unit * v->volume;
  if (!v->side) return amp;
  return (amp >> 9) * (256u + (uint32_t)(127 - (v->side < 0 ? -v->side : v->side)) * 256u / 127u);
}
#else
#define height(v, unit) ((uint32_t)(unit) * (v)->volume)
#endif

static HOT void render_voice(Voice *v, int32_t *mix, uint32_t count, int32_t unit) {
  if (!v->macro) return;
  if (v->pitch != v->osc_pitch || v->fine != v->osc_fine) {
    const PitchStep *s = &pitch_steps[v->pitch - PITCH_MIN];
    v->osc_pitch = v->pitch;
    v->inc = s->inc;
    v->osc_recip = (uint16_t)s->recip_shift;
    v->osc_shift = (uint8_t)(s->recip_shift >> 16);
    v->osc_fine = v->fine;
    if (v->fine) {                                       // 1/256 of the way to the next pitch, up or down
      const int32_t up = v->fine > 0 ? v->pitch < PITCH_MAX : v->pitch == PITCH_MIN;
      const int32_t gap = (int32_t)(s[up ? 1 : -1].inc - s->inc);
      uint32_t shift = 0, short_inc = s->inc + (uint32_t)((gap < 0 ? -gap : gap) * v->fine / 256);
      v->inc = short_inc;
      while (short_inc >> 16) { short_inc >>= 1; ++shift; }
      v->osc_shift = (uint8_t)shift;
      v->osc_recip = (uint16_t)((1u << 30) / short_inc);
    }
  }
  const uint32_t inc = v->inc;
  uint32_t phase = v->phase;
  const uint32_t d = v->duty;
  if (v->noise_freq) {
    if (v->osc_noise != v->noise_freq) {
      v->osc_noise = v->noise_freq;
      v->noise_inc = noise_steps[v->noise_freq];
    }
    uint32_t np = v->noise_phase, ni = v->noise_inc, state = v->lfsr;
    const uint32_t threshold = d * 0x01010101u;
    const uint32_t amp = height(v, unit);
    const int32_t dc = (int32_t)(((amp >> 11) * d * 257u) >> 6);
    for (int32_t *end = mix + count; mix < end; ++mix, phase += inc) {
      *mix += ((d == 255u || phase < threshold) && (state & 1u) ? (int32_t)amp : 0) - dc;
      const uint32_t next = np + ni;
      if (next < np) state = (state >> 1) | (((state ^ (state >> 1)) & 1u) << 14);
      np = next;
    }
    v->phase = phase; v->noise_phase = np; v->lfsr = (uint16_t)state;
    return;
  }
  if (d == 0 || d == 255u || !v->volume) { v->phase = phase + inc * count; return; }

  const uint32_t threshold = d * 0x01010101u;            // duty / 255 of a cycle
  const uint32_t amp = height(v, unit);                  // below 2^27
  const int32_t high = (int32_t)(((amp >> 11) * (255u - d) * 257u) >> 5);
  const int32_t low = high - (int32_t)amp;
  const uint32_t half = amp >> 11, recip = v->osc_recip, shift = v->osc_shift, two = inc * 2u;
  uint32_t fall = phase - threshold;
  for (int32_t *end = mix + count; mix < end; ++mix, phase += inc, fall += inc) {
    int32_t s = phase < threshold ? high : low;
    // Round off the two edges over one sample each (polyBLEP).
    if (phase + inc < two) {
      const uint32_t before = phase >> 31, t = before ? 0u - phase : phase;
      const uint32_t u = 32768u - (((t >> shift) * recip) >> 15);
      const int32_t c = (int32_t)(half * ((u * u) >> 15) >> 5);
      s += before ? c : -c;
    }
    if (fall + inc < two) {
      const uint32_t before = fall >> 31, t = before ? 0u - fall : fall;
      const uint32_t u = 32768u - (((t >> shift) * recip) >> 15);
      const int32_t c = (int32_t)(half * ((u * u) >> 15) >> 5);
      s += before ? -c : c;
    }
    *mix += s;
  }
  v->phase = phase;
}

HOT void player_render(Player *p, int32_t mix[SIDES][AUDIO_BLOCK], uint32_t count) {
  uint32_t at = 0;
#if SIDES == 2
  static int32_t one[AUDIO_BLOCK];                     // a panned voice on its own
#endif
  for (uint32_t i = 0; i < count; ++i) mix[0][i] = 0;
  while (at < count) {
    if (!p->samples_left) {
      player_tick(p);
      p->samples_left = p->tick_samples;
      p->rem_acc += p->tick_rem;
      if (p->rem_acc >= p->hz_milli) { p->rem_acc -= p->hz_milli; ++p->samples_left; }
    }
    const uint32_t n = count - at < p->samples_left ? count - at : p->samples_left;
#if SIDES == 1
    for (uint32_t i = 0; i < p->voices; ++i) render_voice(&p->v[i], mix[0] + at, n, p->v[i].unit);
#else
    // Voices in the center are the same on both sides: mix them once, copy, then add the others.
    int32_t *left = mix[0] + at, *right = mix[1] + at;
    for (uint32_t i = 0; i < p->voices; ++i) if (!p->v[i].side) render_voice(&p->v[i], left, n, p->v[i].unit);
    for (uint32_t i = 0; i < n; ++i) right[i] = left[i];
    for (uint32_t i = 0; i < p->voices; ++i) {
      Voice *v = &p->v[i];
      if (!v->side || !v->macro) continue;
      for (uint32_t k = 0; k < n; ++k) one[k] = 0;
      render_voice(v, one, n, v->unit);
      const int32_t near = 127 - (v->side < 0 ? -v->side : v->side), part = near * 256 / 127;   // of 256
      int32_t *full = v->side < 0 ? left : right, *less = v->side < 0 ? right : left;
      for (uint32_t k = 0; k < n; ++k) { full[k] += one[k]; less[k] += (one[k] >> 8) * part; }
    }
#endif
    at += n;
    p->samples_left -= n;
  }
}
