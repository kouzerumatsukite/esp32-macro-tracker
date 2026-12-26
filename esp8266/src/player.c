#include "player.h"

// ---- Song clock (mirrors advance() in dist/engine.mjs) ---------------------------------------

static void open_order_entry(Player *p) {
  const PackedPattern *pattern = &p->song->patterns[p->song->order[p->order_index]];
  p->stream = pattern->data;
  p->rows_left = pattern->rows;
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
  if (p->unit > (1 << 27) / 256) p->unit = (1 << 27) / 256;      // what render_voice() can hold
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

static HOT void next_row(Player *p) {
  p->frame_in_row = 0;
  if (p->ended) { p->row_frames = next_row_frames(p); return; }
  if (!p->rows_left) {
    if (++p->order_index >= p->order_count) { p->ended = 1; p->row_frames=next_row_frames(p); return; }
    open_order_entry(p);
  } else if (p->tick) ++p->row;
  p->row_frames = next_row_frames(p);
  --p->rows_left;
  if (!p->empty_rows && (*p->stream & 0x80000000u)) p->empty_rows = *p->stream++ & 0xFFFFu;
  if (p->empty_rows) { --p->empty_rows; return; }
  uint32_t e;
  do {
    e = *p->stream++;
    Voice *v = &p->v[(e >> 24) & 15u];
    if (e & (1u << 22)) v->inline_volume = (e >> 16) & 15u;
    if (e & (1u << 21)) {
      const PackedMacro *m = &p->song->macros[(e >> 8) & 255u];
      const uint32_t span = m->span;
      v->macro = m->data;
      v->noise_data = m->noise;
      v->extra = m->extra;
      v->from_duty = v->duty; v->from_level = v->level; v->from_noise = v->noise_freq; v->from_pan = v->pan; v->from_fine = v->fine;
      v->loopstart = (uint16_t)span;
      v->loopend = (uint16_t)(span >> 16);
      v->divisor = (uint8_t)m->divisor;
      if (m->divisor & 256u) v->phase = 0;
      v->base = (uint8_t)e;
      v->step = 0;
      v->hold = 0;
      v->struck = 1;
      ++p->triggers;
    } else if ((e & (1u << 20)) && v->macro) v->base = (uint8_t)e;
  } while (!(e & (1u << 28)));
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
    const uint32_t s = v->macro[v->step];
    int32_t pitch = (int32_t)(s & 255u);
    uint32_t duty = s >> 8 & 255u, level = s >> 16 & 255u, noise = 0;
    int32_t pan = 0, fine = 0;
    if (s & 1u << 28) {
      const int32_t value = (int32_t)(v->noise_data[v->step >> 2] >> ((v->step & 3u) * 8u) & 255u);
      noise = (uint32_t)value + 1u;
      if (s & 1u << 27) {                              // REL: a change of the noise there was, if any
        const int32_t next = v->from_noise + (int8_t)value;
        noise = !v->from_noise ? 0 : next < 1 ? 1 : next > 256 ? 256 : (uint32_t)next;
      }
    }
    if (s >> 24 & 7u) {                                // some of it is relative
      if (s & 1u << 24) pitch = (int32_t)v->base + (int8_t)pitch;
      if (s & 1u << 25) duty = change(v->from_duty, duty);
      if (s & 1u << 26) level = (2u * v->from_level * level + 255u) / 510u;
    }
    if (v->extra) {
      const uint32_t x = v->extra[v->step];
      pan = (int8_t)x + (x & 1u << 16 ? v->from_pan : 0);
      if (pan > 127) pan = 127;
      if (pan < -127) pan = -127;
      fine = (int32_t)x >> 24;
      if (x & 1u << 18) { fine += v->from_fine; if (fine > 127) fine = 127; if (fine < -128) fine = -128; }
      if (!v->hold) {
        if (x & 1u << 17) v->phase = 0;
        v->phase += (x >> 8 & 255u) << 24;
      }
    }
    v->pitch = (int16_t)pitch;
    v->duty = (uint8_t)duty;
    v->level = (uint8_t)level;
    v->noise_freq = (uint16_t)noise;
    v->pan = (int8_t)pan;
    v->fine = (int8_t)fine;
    // round(volume * inline / 15)
    const uint32_t vi = level * v->inline_volume;
    v->volume = v->inline_volume == 15u ? (uint8_t)level : (uint8_t)((vi * 2u + 15u) * 34953u >> 20);
    draw_voice(p, v);
    if (++v->hold >= v->divisor) {
      v->hold = 0;
      if (++v->step >= v->loopend) v->step = v->loopstart;
    }
  }
}

// ---- Voices (the same band-limited PWM as PwmRenderer in dist/audio-buffer.mjs) ---------------

#if SIDES == 1
// One output: a panned voice is the average of its two sides.
static HOT uint32_t height(const Voice *v, int32_t unit) {
  const uint32_t amp = (uint32_t)unit * v->volume;
  if (!v->pan) return amp;
  return (amp >> 9) * (256u + (uint32_t)(127 - (v->pan < 0 ? -v->pan : v->pan)) * 256u / 127u);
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
    for (uint32_t i = 0; i < p->voices; ++i) render_voice(&p->v[i], mix[0] + at, n, p->unit);
#else
    // Voices in the center are the same on both sides: mix them once, copy, then add the others.
    int32_t *left = mix[0] + at, *right = mix[1] + at;
    for (uint32_t i = 0; i < p->voices; ++i) if (!p->v[i].pan) render_voice(&p->v[i], left, n, p->unit);
    for (uint32_t i = 0; i < n; ++i) right[i] = left[i];
    for (uint32_t i = 0; i < p->voices; ++i) {
      Voice *v = &p->v[i];
      if (!v->pan || !v->macro) continue;
      for (uint32_t k = 0; k < n; ++k) one[k] = 0;
      render_voice(v, one, n, p->unit);
      const int32_t near = 127 - (v->pan < 0 ? -v->pan : v->pan), part = near * 256 / 127;   // of 256
      int32_t *full = v->pan < 0 ? left : right, *less = v->pan < 0 ? right : left;
      for (uint32_t k = 0; k < n; ++k) { full[k] += one[k]; less[k] += (one[k] >> 8) * part; }
    }
#endif
    at += n;
    p->samples_left -= n;
  }
}
