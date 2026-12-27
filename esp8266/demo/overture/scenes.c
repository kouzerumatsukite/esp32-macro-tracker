// "Overture for a Small Fox", the title theme of a game that does not exist yet, and now a bit of the game. A small tile
// engine: the map is world.txt, the script story.txt, the pictures art/. All times are beats of the song, * 256.
#include "draw.h"
#include "art.h"

// ---- Pictures --------------------------------------------------------------------------------
static inline void dab(uint8_t *o, uint32_t c, int32_t light) {
  const int32_t v = (int32_t)(c & 15u) * 17 * light >> 8;
  *o = c >= 0xF0u ? (uint8_t)least(v, 255) : (uint8_t)(*o + (least(v, 255) - *o) * (int32_t)(c >> 4) / 15);
}
// Dot for dot, from its top left corner. Only inside x0 <= x < x1, and not above `ceiling`.
static int32_t veil = 256;                              // less than 256: stretch() lets the picture behind shine through
static int32_t ceiling, mirror;                        // mirror: looks the other way
static void blit(uint8_t *px, const Art *a, uint32_t frame, int32_t x, int32_t y, int32_t light, int32_t x0, int32_t x1) {
  if (light <= 0) return;
  const int32_t w = (int32_t)a->w, h = (int32_t)a->h;
  const uint32_t *data = a->data; const uint32_t first = frame * a->w * a->h;
  for (int32_t j = most(0, ceiling - y); j < h && y + j < H; ++j) {
    const uint32_t line = first + (uint32_t)(j * w);
    for (int32_t i = most(0, x0 - x); i < w && x + i < x1; ++i) {
      const uint32_t c = byte_at(data, line + (uint32_t)(mirror ? w - 1 - i : i));
      if (c > 15u) dab(&px[(y + j) * W + x + i], c, light);
    }
    if (j & 1) demo_poll();
  }
}
static void place(uint8_t *px, const Art *a, uint32_t frame, int32_t mid, int32_t bottom, int32_t light) {
  blit(px, a, frame, mid - (int32_t)a->w / 2, bottom - (int32_t)a->h, light, 0, W);
}
// The same in another size: 256 = as it is, for both directions.
static void stretch(uint8_t *px, const Art *a, uint32_t frame, int32_t mid, int32_t bottom, int32_t zx, int32_t zy, int32_t light) {
  const int32_t w = (int32_t)a->w, h = (int32_t)a->h, dw = w * zx >> 8, dh = h * zy >> 8;
  if (dw < 1 || dh < 1 || light <= 0) return;
  const int32_t sx = w * 256 / dw, sy = h * 256 / dh, x = mid - dw / 2, y = bottom - dh;
  for (int32_t j = most(0, -y); j < dh && y + j < H; ++j) {
    const uint32_t line = (frame * a->h + (uint32_t)least(j * sy >> 8, h - 1)) * a->w;
    for (int32_t i = most(0, -x); i < dw && x + i < W; ++i) {
      uint32_t c = byte_at(a->data, line + (uint32_t)least(i * sx >> 8, w - 1));
      if (veil < 256) c = (c & 15u) | ((c >> 4) * (uint32_t)veil >> 8) << 4;
      if (c > 15u) dab(&px[(y + j) * W + x + i], c, light);
    }
    demo_poll();
  }
}
// A strip that repeats forever, or only from `begin` to `end` of its own way.
static void strip(uint8_t *px, const Art *a, int32_t scroll, int32_t y, int32_t light, int32_t begin, int32_t end) {
  const int32_t w = (int32_t)a->w, h = (int32_t)a->h, from = most(0, begin - scroll), to = least(W, end - scroll);
  if (light <= 0 || from >= to) return;
  for (int32_t j = most(0, -y); j < h && y + j < H; ++j) {
    uint8_t *out = &px[(y + j) * W];
    uint32_t i = (uint32_t)(scroll + from) % (uint32_t)w; const uint32_t line = (uint32_t)(j * w);
    for (int32_t x = from; x < to; ++x) {
      const uint32_t c = byte_at(a->data, line + i);
      if (c > 15u) dab(&out[x], c, light);
      if (++i == (uint32_t)w) i = 0;
    }
    demo_poll();
  }
}
#define ALWAYS -1000000, 1000000
static void lamp(uint8_t *px, int32_t cx, int32_t cy, int32_t r, int32_t dark) {   // dark: what is left of the light outside
  const int32_t rr = r * r, k = 65536 / rr;
  for (int32_t y = 0; y < H; ++y) {
    for (int32_t x = 0; x < W; ++x) {
      const int32_t in = rr - (x - cx) * (x - cx) - (y - cy) * (y - cy) * 2, q = in > 0 ? in * k >> 8 : 0;
      px[y * W + x] = (uint8_t)(px[y * W + x] * (dark + ((256 - dark) * least(q * 2, 256) >> 8)) >> 8);
    }
    demo_poll();
  }
}
static void rays(uint8_t *px, int32_t cx, int32_t cy, uint32_t turn, uint32_t many, int32_t light) {   // light beams around a point
  for (int32_t y = 0; y < H; ++y) {
    const int32_t dy = y - cy, ay = dy < 0 ? -1 - dy : dy;
    for (int32_t x = 0; x < W; ++x) {
      const int32_t dx = x - cx, ax = dx < 0 ? -1 - dx : dx;
      const uint32_t i = (uint32_t)(least(ay, 39) * 96 + least(ax, 95));
      uint32_t a = angle_map[i >> 1] >> ((i & 1u) * 16u) & 0xFFFFu;
      if (dx < 0) a = 32768u - a;
      if (dy < 0) a = 65536u - a;
      const int32_t v = size_of((int32_t)((a * many + turn) & 65535u) - 32768) / 128;   // 0 to 256
      px[y * W + x] = (uint8_t)clip(px[y * W + x] + (clip((v - 100) * 4) * light >> 8));
      if ((x & 31) == 31) demo_poll();
    }
  }
}

// ---- Time ------------------------------------------------------------------------------------
static inline int32_t beat_at(uint32_t i) { return (int32_t)(beat_ms[i >> 1] >> ((i & 1u) * 16u) & 0xFFFFu) * 4; }
static int32_t beat_now(const Sync *s) {
  const int32_t at = (int32_t)s->ms;
  uint32_t low = 0, high = BEATS;
  if (at <= beat_at(0)) return 0;
  if (at >= beat_at(BEATS)) return BEATS * 256 + (at - beat_at(BEATS)) / 4;   // the clock goes on when the music is over
  while (high - low > 1u) { const uint32_t mid = (low + high) / 2u; if (beat_at(mid) <= at) low = mid; else high = mid; }
  return (int32_t)low * 256 + (at - beat_at(low)) * 256 / (beat_at(low + 1u) - beat_at(low));
}
#define B(x) ((int32_t)((x) * 256))
static int32_t between(int32_t b, int32_t from, int32_t to) { return b <= from ? 0 : b >= to ? 256 : (b - from) * 256 / (to - from); }   // 0 to 256
static int32_t fade(int32_t b, int32_t from, int32_t to) { return smooth(between(b, from, to)); }

// ---- Effects ---------------------------------------------------------------------------------
enum {STAR_FX = 0, GLINT_FX = 6, HEART_FX = 15, NOTE_FX, NOTES_FX, SHOOTING_FX, RAIN_FX, WISPS_FX, BURST_FX, RING_FX};
static void twinkles(uint8_t *px, const Sync *s, uint32_t many, int32_t rows, int32_t light) {   // here and there, always somewhere else
  for (uint32_t i = 0; i < many; ++i) {
    const uint32_t t = s->ms + i * 977u, turn = t / 1900u, frame = t % 1900u / 95u, h = hash(turn, i + 60u);
    if (frame < 6u) place(px, &effects, (h >> 20 & 1u) * 6u + frame, (int32_t)(h & 127u), (int32_t)(h >> 8) % rows + 10, light);
  }
}
static void script(uint8_t *px, int32_t b) {            // the effects of story.txt
  for (uint32_t i = 0; i < EFFECTS; ++i) {
    const Effect *e = &effect[i]; const int32_t age = b - e->beat, kind = e->kind, slow = kind == SHOOTING_FX ? 256 : kind == WISPS_FX ? 900 : 600;
    if (age < 0) break;
    if (age >= slow) continue;
    const int32_t part = age * 256 / slow, out = least((256 - part) * 3, 256);
    int32_t x = e->x, y = e->y + 10;
    if (kind < 12) { place(px, &effects, (uint32_t)(kind + part * 6 / 256), x, y, 256); continue; }
    if (kind == HEART_FX || kind == NOTE_FX || kind == NOTES_FX || kind == WISPS_FX) { y -= part * 14 >> 8; x += sn((uint32_t)part * 5u) >> 13; }
    if (kind == SHOOTING_FX) { x -= part * 56 >> 8; y += part * 18 >> 8; }
    if (kind == RAIN_FX) y += part * 16 >> 8;
    const int32_t zoom = kind == BURST_FX || kind == RING_FX ? 110 + part * 2 : least(120 + part * 4, 256);
    stretch(px, &effects, (uint32_t)kind, x, y + (((20 * zoom >> 8) - 20) / 2), zoom, zoom, out);
  }
}

// ---- Sun, moon and more: the `sky` lines of story.txt. Every scene calls this between its sky and the rest. ---------
static void heavens_above(uint8_t *px, int32_t b, int32_t aside_x) {
  for (uint32_t i = 0; i < HEAVENS; ++i) {
    const Heaven *o = &heaven[i];
    if (b < o->from || b >= o->to) continue;
    const int32_t p = (b - o->from) * 256 / (o->to - o->from), see = least(least((b - o->from) / 2, (o->to - b) / 2), 256);
    const int32_t x = o->x0 + ((o->x1 - o->x0) * p >> 8) + aside_x, y = o->y0 + ((o->y1 - o->y0) * p >> 8);
    if (o->what <= 5 || (o->what >= 17 && o->what <= 19)) glow(px, x, y, 24, o->light * see >> 10);   // moons and suns shine
    veil = see; stretch(px, &heavens, (uint32_t)o->what, x, y + (15 * o->zoom >> 8), o->zoom, o->zoom, o->light); veil = 256;
  }
}

// ---- Letters that move -----------------------------------------------------------------------
typedef struct { int32_t x, y, see, zoom; } Move;       // where a letter goes, how much of it is there, and how big it is (256 = all)
static int32_t spring(int32_t p) { return p >= 256 ? 256 : 256 - ((256 - p) * (256 - p) >> 8) + (sn((uint32_t)p * 2u) * 70 >> 14); }   // 0 to 256, and a bit too far on the way
// age: since this letter came, in beats * 256. t: a clock. strong: how far it may go, 256 = 4 pixels.
static Move move_letter(uint32_t style, int32_t i, int32_t age, uint32_t t, int32_t strong) {
  Move m = {0, 0, least(most(age, 0) * 4, 256), 256};
  const uint32_t n = (uint32_t)i;
  switch (style) {
    case WAVE_TEXT: m.y = sn(t + n * 150u) * strong >> 21; break;
    case BOUNCE_TEXT: m.y = 1 - (size_of(sn(t + n * 110u)) * strong >> 20); break;
    case SHAKE_TEXT: { const uint32_t h = hash(n, t / 24u); m.x = (int32_t)(h % 3u) - 1; m.y = ((int32_t)(h >> 4) % 5 - 2) * strong >> 8; break; }
    case TREMBLE_TEXT: m.y = (int32_t)((t / 20u + n) & 1u); m.x = (hash(n, t / 40u) & 3u) == 0u; break;
    case DROP_TEXT: m.y = -(256 - spring(age)) * strong >> 12; break;
    case SLIDE_TEXT: m.x = (256 - smooth(age / 2)) >> 2; break;
    case FADE_TEXT: m.see = least(most(age, 0), 256); m.y = sn(t / 3u + n * 120u) * strong >> 22; break;
    case SINK_TEXT: m.y = (smooth(age / 2) * strong >> 15) + ((int32_t)(hash(n, 4u) & 1u)); break;
    case POP_TEXT: m.zoom = most(spring(age), 1); m.y = sn(t + n * 150u) >> 13; break;
    case FLOAT_TEXT: m.see = least(most(age, 0), 256); m.y = -(least(age, 1400) / 130) + (sn(t / 2u + n * 170u) >> 13); m.x = sn(t / 3u + n * 90u) >> 13; break;
    default: break;
  }
  return m;
}
static void letter(uint8_t *px, uint32_t frame, int32_t x, int32_t y, int32_t zoom, int32_t see) {
  if (see <= 0 || x <= -40 || x >= W + 40) return;
  veil = see; stretch(px, &letters, frame, x + ((int32_t)letters.w * zoom >> 9), y + ((int32_t)letters.h * zoom >> 8), zoom, zoom, 256); veil = 256;
}
static void shout(uint8_t *px, const Sync *s, int32_t b) {   // the shouts of story.txt: big letters in the picture
  for (uint32_t k = 0; k < SHOUTS; ++k) {
    const Shout *o = &shouts[k];
    if (b < o->from || b >= o->to) continue;
    int32_t x = o->x; const int32_t left = least((o->to - b) * 2, 256);
    if (o->style == MARQUEE_TEXT) {                     // from right to left, slower in the middle
      const int32_t p = (b - o->from) * 256 / (o->to - o->from) - 128; int32_t wide = 0;
      for (uint32_t i = 0, c; (c = byte_at(o->text, i)); ++i) wide += (int32_t)byte_at(letter_widths, c - 1u);
      wide = wide * o->zoom >> 8;
      x = 64 - wide / 2 - (p * p / 128 * p / 128 + p) * (W + wide) / 512;
    }
    for (uint32_t i = 0, c; (c = byte_at(o->text, i)); ++i) {
      const Move m = move_letter(o->style == MARQUEE_TEXT ? WAVE_TEXT : (uint32_t)o->style, (int32_t)i, b - o->from - (int32_t)i * 24, s->ms, 512);
      const int32_t zoom = o->zoom * m.zoom >> 8;
      if (c > 1u && b - o->from >= (int32_t)i * 24) letter(px, c - 1u, x + m.x, o->y + m.y + ((o->zoom - zoom) * 9 >> 8), zoom, m.see * left >> 8);
      x += (int32_t)byte_at(letter_widths, c - 1u) * o->zoom >> 8;
    }
    demo_poll();
  }
}

// ---- Who speaks ------------------------------------------------------------------------------
static int32_t arrive(const Say *s, int32_t b) {       // 0 to 256: comes and goes, but not between two pages of the same speech
  return smooth(least(s->pages & 1u ? 256 : (b - (int32_t)s->from) * 2, s->pages & 2u ? 256 : ((int32_t)s->to - b) * 2));
}
static const Say *saying(int32_t b) {
  for (uint32_t i = 0; i < SAYS; ++i) if (b >= (int32_t)story[i].from && b < (int32_t)story[i].to) return &story[i];
  return 0;
}
static int32_t on_the_left(const Say *s, int32_t b) { return s->who == KOUZY && b >= B(160); }   // when both are in the picture, everybody has a side
static int32_t aside(int32_t b) {                       // and the picture moves over, so that nobody stands behind a portrait
  const Say *s = saying(b);
  if (!s || s->who == NOBODY || b < B(160)) return 0;
  const int32_t in = arrive(s, b) * 21 / 256;
  return on_the_left(s, b) ? in : -in;
}
static void portrait(uint8_t *px, int32_t b) {
  const Say *s = saying(b);
  if (!s || s->who == NOBODY) return;
  const int32_t in = arrive(s, b);
  const int32_t left = on_the_left(s, b);
  const int32_t w = 42, x = left ? -w - 2 + (in * (w + 4) >> 8) : W + 2 - (in * (w + 4) >> 8), y = 4;
  for (int32_t j = 0; j <= 38; ++j) for (int32_t i = most(0, -x); i < w && x + i < W; ++i) px[(y + j) * W + x + i] = (uint8_t)(24 + j);
  demo_poll();
  const int32_t x0 = most(x, 0), x1 = least(x + w, W);
  // Pictures end at the frame: at the sides by x0 and x1, below by drawing the edge again.
  if (s->who == VOICE) { blit(px, &voice, 0, x, y, 256, x0, x1); return; }
  ceiling = y;
  if (s->who == KOUZY) blit(px, &kouzy_faces, s->face, x, y, 256, x0, x1);
  else blit(px, s->who == CUTIEDOT ? &cutiedot_faces : &friend_faces, s->face, x, y, 256, x0, x1);
  ceiling = 0;
  blit(px, &frame_face, s->who == KOUZY ? 0u : s->who == CUTIEDOT ? 1u : 3u, x - 2, y - 2, 256, 0, W);
  for (int32_t i = x0; i < x1; ++i) for (int32_t j = 45; j < H; ++j) px[j * W + i] = (uint8_t)(px[j * W + i] / 4);
}

// Whoever speaks acts it out. Returns 0 if they have nothing to say, and somebody else has to draw them.
static int32_t act(uint8_t *px, uint32_t who, int32_t x, int32_t bottom, int32_t b, int32_t light) {
  const Say *s = saying(b);
  if (!s || s->who != who || !s->pose) return 0;
  const int32_t since = s->pages & 1u ? 999 : b - (int32_t)s->from, up = since < 160 ? sn((uint32_t)since * 512u / 160u) * 4 >> 14 : 0;   // a little hop when it starts
  const int32_t shiver = who == KOUZY && s->pose == 5u ? (b >> 4 & 1) : 0;
  place(px, who == KOUZY ? &kouzy_poses : &cutiedot_poses, s->pose - 1u, x + shiver, bottom - up, light);
  return 1;
}

// ---- The world -------------------------------------------------------------------------------
static inline int32_t cell(int32_t x, int32_t y) { return x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H ? 0 : (int32_t)byte_at(world_cells, (uint32_t)(y * WORLD_W + x)); }
static uint32_t way;                                    // how he goes there: WALK, TROT, RUN, FLEE
static int32_t walked(int32_t b, int32_t *moving) {     // where Kouzy is, in pixels
  uint32_t i = 0;
  while (i + 1u < STEPS && b >= (int32_t)walk[i + 1u].beat) ++i;
  const int32_t x = (int32_t)walk[i].x;
  *moving = 0; way = walk[i].how;
  if (i + 1u >= STEPS || b <= (int32_t)walk[i].beat) return x;
  const int32_t there = (int32_t)walk[i + 1u].x, far = (int32_t)(walk[i + 1u].beat - walk[i].beat);
  *moving = there != x;
  return x + (there - x) * (b - (int32_t)walk[i].beat) / far;
}
static void tiles_at(uint8_t *px, int32_t camx, int32_t camy, int32_t light) {
  for (int32_t ty = camy >> 4; ty <= (camy + H - 1) >> 4; ++ty) for (int32_t tx = camx >> 4; tx <= (camx + W - 1) >> 4; ++tx) {
    const int32_t c = cell(tx, ty);
    if (c) blit(px, &tiles, (uint32_t)c - 1u, tx * 16 - camx, ty * 16 - camy, light, 0, W);
  }
}
static void fly_notes(uint8_t *px, const Sync *s, uint32_t voice, int32_t x, int32_t y, int32_t drift) {   // a note for a note
  const int32_t age = s->voice_since[voice];
  if (age < 900) place(px, age & 256 ? &notes : &note, 0, x + (age * drift >> 7) + (sn((uint32_t)age) >> 12), y - age / 40, 256 - age / 5);
}
static uint32_t breath(int32_t b) {                     // half a beat for every picture
  static const uint32_t order[] FLASH = {0, 1, 2, 5, 4, 7, 1, 3, 5, 2, 4, 6};
  return order[(uint32_t)(b >> 7) % 12u];
}
static void play(uint8_t *px, const Sync *s, int32_t b, int32_t x, int32_t bottom) {   // he bows a little with every note
  place(px, &kouzy_play, breath(b), x + (s->voice_since[1] < 130), bottom, 256);
  fly_notes(px, s, 1, x + 22, bottom - 26, 2);
}
// His tune: it was in his tail all the time. After it he holds the clarinet until the two of them agree.
static void clarinet(uint8_t *px, const Sync *s, int32_t b, int32_t x, int32_t bottom) {
  static const uint32_t steps[][2] FLASH = {   // until this beat, this picture: 0-7 pull, 8-15 ready
    {(uint32_t)B(165.6), 0}, {(uint32_t)B(166.1), 1}, {(uint32_t)B(166.7), 2}, {(uint32_t)B(167.1), 3}, {(uint32_t)B(167.7), 4}, {(uint32_t)B(168.5), 5}, {(uint32_t)B(169), 7}, {(uint32_t)B(169.4), 10},
    {(uint32_t)B(169.7), 11}, {(uint32_t)B(170), 12}, {(uint32_t)B(175.2), 99}, {(uint32_t)B(176), 14}, {(uint32_t)B(183.2), 9}, {(uint32_t)B(187.5), 8}};
  uint32_t i = 0;
  while (b >= (int32_t)steps[i][0]) ++i;
  const uint32_t p = steps[i][1];
  if (p == 99u) { play(px, s, b, x, bottom); return; }
  const int32_t since = i ? b - (int32_t)steps[i - 1u][0] : 999, up = (p == 5u || p == 9u) && since < 160 ? sn((uint32_t)since * 512u / 160u) * 4 >> 14 : 0;   // tadaa, and: huh?!
  place(px, p < 8u ? &kouzy_pull : &kouzy_ready, p & 7u, x, bottom - up, 256);
}
static void close_up(uint8_t *px, const Sync *s, int32_t b) {   // the clarinet is small, so there is a second picture of it
  const int32_t in = smooth(least((b - B(170.3)) * 2, (B(173.8) - b) * 2)), left = W + 2 - (in * 48 >> 8);
  if (in <= 0) return;
  for (int32_t j = 4; j < 43; ++j) for (int32_t i = left; i < least(left + 42, W); ++i) px[j * W + i] = (uint8_t)(16 + j);
  demo_poll();
  blit(px, &kouzy_solo, breath(b), left, 4 + (s->voice_since[1] < 130), 256, 0, W);
  blit(px, &frame_face, 0, left - 2, 2, 256, 0, W);
  fly_notes(px, s, 1, left - 4, 24, -4);
}
static void petals(uint8_t *px, const Sync *s, int32_t scroll, int32_t many) {
  for (int32_t i = 0; i < many; ++i) {
    const uint32_t h = hash((uint32_t)i, 5u); const int32_t fall = (int32_t)(s->ms / (24u + (h & 15u)) + (h >> 8)) & 63;
    const int32_t x = ((int32_t)(h >> 4 & 255u) - scroll + (sn(s->ms / 3u + h) >> 11) - (int32_t)(s->ms >> 6)) & 127;
    add(px, x, fall - 8, 150); add(px, x + 1, fall - 8, 90);
  }
}
static void world(uint8_t *px, const Sync *s, int32_t b) {
  int32_t moving;
  const int32_t wx = walked(b, &moving), at = least(wx, WORLD_W * 16 - 2) >> 1;
  const uint32_t how = way;
  const uint32_t p = world_path[at], q = world_path[least(at + 1, WORLD_W * 8 - 1)];
  const int32_t foot = (wx & 1 ? (int32_t)((p & 255u) + (q & 255u)) / 2 : (int32_t)(p & 255u)), jump = (int32_t)(p >> 16 & 255u);
  const int32_t climb = (int32_t)(world_path[most(at - 3, 0)] & 255u) - (int32_t)(world_path[least(at + 3, WORLD_W * 8 - 1)] & 255u), rise = jump || (climb > -3 && climb < 3) ? 0 : climb;   // uphill, downhill
  const int32_t meet = fade(b, B(174), B(178));         // the camera makes room for two
  const int32_t camx = wx - 40 - (meet * 5 >> 8) - (b < B(174) ? aside(b) * 3 / 2 : aside(b)), camy = least((int32_t)(p >> 8 & 255u), foot - 41), fx = wx - camx, fy = foot - camy;
  const int32_t night = fade(b, B(98), B(111)), wood = b >= B(108) && b < B(160), clearing = b >= B(160), open = fade(b, B(175), B(183));
  const int32_t day = 150 + (fade(b, B(48), B(54)) * 106 >> 8), light = clearing ? 150 + (open * 90 >> 8) : day - (night * (day - 120) >> 8);
  // Far away
  fill(px, night < 256 ? (uint32_t)((int32_t)(hills_day.data[0] & 15u) * 17 * (day * (256 - night) >> 8) >> 8) : 0);
  if (night < 256) strip(px, &hills_day, camx / 6, (64 - camy) / 3 - 4, (day * (256 - night)) >> 8, ALWAYS);
  if (night > 0) strip(px, &sky_night, camx / 12 + 130, 0, (night * (clearing ? 130 + (open >> 1) : 190)) >> 8, ALWAYS);
  heavens_above(px, b, 0);
  if (night < 256) strip(px, &trees_pink, camx / 3, 6 + (64 - camy) / 2, (light * 150) >> 8, -200, 330);
  if (clearing) { strip(px, &mountains, camx / 4, 9, light / 2, 150, 1000000); strip(px, &wood_mid, camx / 2, 20, light * 3 / 4, ALWAYS); }
  else if (camx > 500) {                                // the wood: far, not so far, and here. By day it is still friendly
    strip(px, &wood_far, camx / 6, 8, night * 200 >> 8, ALWAYS);
    strip(px, &wood_mid, camx / 4, 16, night * 190 >> 8, ALWAYS);
    strip(px, &wood_trees, camx / 2, 9, 250 - (night * 60 >> 8), 400, 1000000);
  }
  if (clearing) strip(px, &trees_pink, camx / 2, 48 - (open * 40 >> 8), open * 200 >> 8, ALWAYS);
  const int32_t shut = b < B(170) ? fade(b, B(154), B(159)) : 256 - fade(b, B(175), B(179.5));   // two old trees close around him, and open when he is not alone any more
  if (shut && night > 0) {
    const int32_t out = 22 + ((256 - shut) * 116 >> 8), old = 230 - (open >> 1);
    strip(px, &wood_gate, out, 0, old, 0, 100); strip(px, &wood_gate, 336 - W - out, 0, old, 222, 336);
  }
  // Here
  for (uint32_t i = 0; i < THINGS; ++i) {
    const Thing *o = &world_things[i]; const int32_t x = (int32_t)o->x - camx;
    if (x > -26 && x < W + 26) place(px, o->art, 0, x, (int32_t)o->y - camy + 1, light);
  }
  tiles_at(px, camx, camy, light);
  if (b >= B(149) && b < B(160)) {                      // somebody else is running, too. Only a shadow, for now
    const int32_t x = -30 + (b - B(149)) * 34 / B(8), i = least(most(camx + x, 0), WORLD_W * 16 - 2) >> 1;
    place(px, &cutiedot_run, (uint32_t)(b >> 4) & 7u, least(x, 6), (int32_t)(world_path[i] & 255u) - camy + 3, 110);
  }
  // Kouzy
  const int32_t steps = wx * 8 / 26;                    // eight frames are two steps
  if (clearing && b >= B(165) && b < B(187.5)) clarinet(px, s, b, fx, fy + 2);
  else if (!moving && act(px, KOUZY, fx, fy + 2, b, 256)) {}
  else if (b >= B(187.5)) place(px, &kouzy_front, (uint32_t)(b >> 6) & 3u, fx, fy + 2, 256);
  else if (moving && p >> 24) {
    place(px, b >= B(108) ? &kouzy_scare : wx < 23 * 16 || how == WALK ? &kouzy_hop : &kouzy_jump, (p >> 24) - 1u, fx, fy + 3, 256);   // small jumps with a small smile, and none in the dark wood
  }
  else if (moving && how == TROT && rise) place(px, &kouzy_slope, ((uint32_t)(wx / 5) & 3u) + (rise < 0 ? 4u : 0u), fx, fy + 5, 256);
  else if (moving && how) place(px, how == TROT ? &kouzy_trot : how == RUN ? &kouzy_run : &kouzy_flee, (uint32_t)(wx / (how == TROT ? 4 : 9)) & 7u, fx, fy + 3, 256);
  else if (moving) place(px, &kouzy_walk, (uint32_t)steps & 7u, fx, fy + 2, 256);
  else place(px, &kouzy_idle, (uint32_t)(b >> 7) & 7u, fx, fy + 2, 256);
  if (b >= B(174)) {                                    // and there she is
    const int32_t come = between(b, B(174), B(177.3)), x = W + 26 - (come * 70 >> 8) + aside(b);
    mirror = 1;                                         // she looks at him
    if (come < 256) place(px, &cutiedot_trot, (uint32_t)(b >> 5) & 7u, x, fy + 4, 256);
    else if (!act(px, CUTIEDOT, x, fy + 2, b, 256)) place(px, b >= B(187.5) ? &cutiedot_front : &cutiedot_walk, b >= B(187.5) ? (uint32_t)(b >> 6) & 3u : 0u, x, fy + (b >= B(187.5) ? 2 : 3), 256);
    mirror = 0;
    if (b >= B(176) && b < B(192)) fly_notes(px, s, 0, x + 4, fy - 30, -1);
  }
  if (!wood && !clearing && night < 200) petals(px, s, camx, 6 + (b > B(80) ? 10 : 0));
  if (open > 60) petals(px, s, 0, open / 14);
  if (clearing) twinkles(px, s, 5, 30, 200);
  if (!clearing && b < B(100)) { fly_notes(px, s, 2, fx + 24, 24, 3); if (b >= B(80)) fly_notes(px, s, 8, 100, 20, -1); }
  // Close to us: dark plants, and four times somebody looks out from behind one, when the flute plays. Only his halo gives light.
  // `trees`: the beats at which a plant stands right of Kouzy, and which. `looks`: when somebody looks out, and from which tree.
  static const uint32_t trees[][2] FLASH = {{(uint32_t)B(100), 1}, {(uint32_t)B(124), 0}, {(uint32_t)B(133), 3}, {(uint32_t)B(140), 0}, {(uint32_t)B(148), 5}, {(uint32_t)B(152), 0}, {(uint32_t)B(156), 7}};
  static const uint32_t looks[][3] FLASH = {{(uint32_t)B(118.8), 1, 1}, {(uint32_t)B(126.3), 1, 2}, {(uint32_t)B(136), 3, 3}, {(uint32_t)B(142.3), 3, 6}};   // a rabbit, a squirrel, a mouse, and somebody with eyes
  if (wood || (night > 0 && !clearing)) {
    for (uint32_t k = 0; k < 7u; ++k) {
      int32_t unused; const int32_t x = 74 - ((wx - walked((int32_t)trees[k][0], &unused)) * 3 >> 1);
      if (x < -40 || x > W + 40) continue;
      for (uint32_t i = 0; i < 4u; ++i) if (looks[i][1] == k) {
        const int32_t from = (int32_t)looks[i][0], up = smooth(least((b - from) * 2, (from + B(2.8) - b) * 2));
        if (up > 0) place(px, &hider, looks[i][2], x + 4 + (up * 28 >> 8), 46, 256);
      }
      place(px, &near, trees[k][1], x, 50, 256);
    }
    if (wood) {                                         // leaves above and flowers below go by
      for (int32_t x = 150 - (camx * 3 / 2) % 170, n = (camx * 3 / 2) / 170; x < W + 40; x += 170, ++n) place(px, &near, n & 1 ? 4u : 2u, x, 44, 230);
      strip(px, &wood_floor, camx * 5 / 4, 37, 150, ALWAYS);
    }
    for (int32_t i = 0; i < 5 && wood; ++i) {           // and eyes
      const uint32_t h = hash((uint32_t)i, (uint32_t)(b >> 10)); const int32_t x = (int32_t)(h & 127u), y = 6 + (int32_t)(h >> 8 & 15u), on = (b & 1023) > 160 && (b & 1023) < 860 && ((h >> 12) + (uint32_t)(b >> 6)) % 13u != 0u;
      if (on) { box(px, x, y, x + 2, y + 1, 255); box(px, x + 4, y, x + 6, y + 1, 255); }
    }
    lamp(px, fx + 12, fy - 28, 84 + fades(s->voice_since[14], 300) / 24, 256 - (night * 150 >> 8));
  } else if (clearing && open < 256) lamp(px, fx + 6, fy - 16, 72 + open / 2, 70 + (open * 186 >> 8));
  if (wood || clearing || night > 128) glow(px, fx, fy - 40, 9, 90);
  if (clearing && b < B(176)) for (int32_t k = 0; k < 6; ++k) {   // little paws, left and right, with the plucked strings
    const int32_t when = (b - B(2) / 3) & ~255, old_beat = when - k * 256 + B(2) / 3, age = b - old_beat;
    if (old_beat < B(160.5) || age < 0) continue;
    const int32_t n = old_beat >> 8, side = n & 1;
    place(px, &paw, 0, side ? 104 - (n * 5 & 15) : 12 + (n * 7 & 15), 44 - (n * 3 & 3), 256 - age / 5);
  }
  if (clearing) close_up(px, s, b);
}

// ---- Curtain ---------------------------------------------------------------------------------
static void curtain(uint8_t *px, int32_t open, int32_t light) {   // open: 0 to 256
  const int32_t gap = open * 68 >> 8, wide = 64 - gap, half = (int32_t)curtains.w / 2;
  if (wide < 2) return;
  for (int32_t y = 0; y < H; ++y) {
    const uint32_t line = (uint32_t)(y + (int32_t)curtains.h - H - 1) * curtains.w;
    for (int32_t x = 0; x < wide; ++x) {
      const int32_t u = 2 + x * (half - 2) / wide;
      dab(&px[y * W + x], byte_at(curtains.data, line + (uint32_t)u) | 0xF0u, light); dab(&px[y * W + 127 - x], byte_at(curtains.data, line + curtains.w - 1u - (uint32_t)u) | 0xF0u, light);
    }
    demo_poll();
  }
}
static void ring(uint8_t *px, int32_t cx, int32_t cy, int32_t age) {   // a call through the mist
  if (age > 1500) return;
  const int32_t r = age / 16 + 2, v = (1500 - age) / 9;
  for (int32_t y = 0; y < H; ++y) {
    for (int32_t x = 0; x < W; ++x) {
      const int32_t d = size_of((x - cx) * (x - cx) + (y - cy) * (y - cy) - r * r) / r;
      if (d < 4) { uint8_t *o = &px[y * W + x]; *o = (uint8_t)clip(*o + v * (4 - d) / 4); }
    }
    demo_poll();
  }
}
static void mist(uint8_t *px, const Sync *s, int32_t thick) {
  const uint32_t t = s->ms / 20u;
  for (int32_t y = 0; y < H; ++y) {
    const int32_t deep = 60 + y * 4, wave = sn(t + (uint32_t)y * 30u) >> 7;
    for (int32_t x = 0; x < W; ++x) {
      const int32_t m = most(0, deep + ((sn((uint32_t)(x * 9 + wave) + t) + sn((uint32_t)(x * 5 + y * 22) - t * 2u)) >> 9)) * thick >> 8;
      uint8_t *o = &px[y * W + x]; *o = (uint8_t)(*o + ((165 - *o) * least(m, 240) >> 8));
      if ((x & 63) == 63) demo_poll();
    }
  }
}
static void opening(uint8_t *px, const Sync *s, int32_t b) {
  fill(px, 0);
  strip(px, &sky_night, 150 + (int32_t)(s->ms >> 9), 0, 220, ALWAYS);
  heavens_above(px, b, 0);
  strip(px, &wood_mid, (int32_t)(s->ms >> 8), 17, 160, ALWAYS);
  strip(px, &ground, 200, 24, 130, ALWAYS);
  const int32_t here = fade(b, B(8), B(12));
  if (here && !act(px, KOUZY, 64, 46, b, 256)) place(px, &kouzy_idle, (uint32_t)(b >> 7) & 7u, 64, 46, 256);
  mist(px, s, 200 - (here * 90 >> 8) - (fade(b, B(20), B(26)) * 60 >> 8));
  if (b > B(1)) ring(px, 6, 16, s->voice_since[0]);
  if (b > B(6)) ring(px, 122, 20, s->voice_since[1]);
  const int32_t title = fade(b, B(24), B(25.5));
  if (title) { dim(px, 256 - title * 5 / 8); place(px, &logo, 0, 64, 4 + (title * 37 >> 8), title); }
  if (b > B(8)) twinkles(px, s, title ? 8 : 3, 34, 240);
  curtain(px, fade(b, B(0.5), B(7)), 200 + (fade(b, 0, B(3)) >> 2));
}

// ---- The gates open --------------------------------------------------------------------------
static void gates(uint8_t *px, const Sync *s, int32_t b) {
  const int32_t rush = between(b, B(43.5), B(48)), near = rush * rush >> 8, open = fade(b, B(39), B(42)), awake = fade(b, B(36.5), B(38));
  const int32_t cx = 44 + (fade(b, B(43.5), B(46)) * 20 >> 8), zoom = 256 + (near * 1100 >> 8), bottom = 47 + (near * 60 >> 8);
  const uint32_t frame = b < B(37.5) ? 0u : b < B(39) ? 1u : b < B(41) ? 2u : 3u;   // asleep, awake, the swirl, open
  fill(px, 0);
  strip(px, &sky_night, 250, 0, 120, ALWAYS);
  heavens_above(px, b, 0);
  strip(px, &mountains, 40, 8, 110 + (open >> 2), ALWAYS);
  strip(px, &ground, 20, 26, 120 + (open >> 2), ALWAYS);
  const int32_t mid = bottom - ((int32_t)gate.h * zoom >> 8) * 45 / 100;
  if (awake) glow(px, cx, mid, 16 + (open * 24 >> 8) + (near >> 3), 40 + awake / 6 + open / 3);
  stretch(px, &gate, frame, cx, bottom, zoom, zoom, 170 + (awake * 86 >> 8));
  if (open) rays(px, cx, mid, (uint32_t)b * 24u, 9, (open * 50 >> 8) + near / 4);
  if (frame == 2u) ring(px, cx, mid, (int32_t)(s->ms % 700u) + 100);
  const int32_t go = fade(b, B(32), B(36)), in = between(b, B(43.5), B(47)), walking = b < B(36) || b > B(43.5), size = 270 - (go * 90 >> 8) - (in * 60 >> 8);
  stretch(px, &kouzy_back, walking ? (uint32_t)(b >> 6) & 7u : 0u, cx, 64 - (go * 14 >> 8) - (in * 8 >> 8), size, size, 256 - (in >> 1));
  flash(px, fade(b, B(46), B(48)) * 200 / 256);
}

// ---- Everyone --------------------------------------------------------------------------------
static void everyone(uint8_t *px, const Sync *s, int32_t b) {
  const int32_t over = aside(b);
  static const Art *const friends[] FLASH = {&friend_violin, &friend_cello, &friend_harp, &friend_horn, &friend_trumpet, &friend_bass, &friend_drum, &friend_cymbal};
  static const uint32_t voices[] FLASH = {0x0432u, 0x0056u, 0x00CDu, 0x0089u, 0x00ABu, 0x0077u, 0x00EEu, 0x00FFu};
  const int32_t end = fade(b, B(240), B(252)), hit = fades(s->voice_since[15], 260);
  sky(px, 10, 40, H);
  rays(px, 64, 40, (uint32_t)b * 20u, 10, 34 + hit / 8);
  strip(px, &trees_pink, 250 + (b >> 7), 2, 50, ALWAYS);
  // Along the orchestra and back; whoever speaks gets the camera, and the two in front step out of the way.
  const Say *say = saying(b); int32_t solo = 0, spot = 0;
  if (say && say->who >= VIXEN) {
    static const uint32_t seat[] FLASH = {0, 1, 5, 3, 4, 2, 6, 7};
    const int32_t here = (int32_t)seat[say->who - VIXEN] * 41 + 20 - 44, start = (b - (int32_t)say->from) * 3 / 2, stop = ((int32_t)say->to - b) * 3 / 2;
    const Say *before = say > story && say[-1].who >= VIXEN && say[-1].to == say->from ? say - 1 : 0, *after = say < story + SAYS - 1 && say[1].who >= VIXEN && say[1].from == say->to ? say + 1 : 0;
    solo = smooth(least(before ? 256 : start, after ? 256 : stop)); spot = here;
    if (before) { const int32_t there = (int32_t)seat[before->who - VIXEN] * 41 + 20 - 44; spot = there + ((here - there) * smooth(start) >> 8); }   // straight on to the next one
  }
  int32_t pan = 100 + (sn((uint32_t)(b - B(192)) / 14u + 768u) * (100 - (end * 80 >> 8)) >> 14);
  pan += (spot - pan) * solo >> 8;
  for (int32_t i = 0; i < 8; ++i) {
    const uint32_t v = voices[i]; int32_t loud = 0, since = 9999;
    for (uint32_t k = 0; k < 12u; k += 4u) { const uint32_t n = v >> k & 15u; if (k == 8u && !n) break; loud = most(loud, s->voice_loud[n]); since = least(since, s->voice_since[n]); }
    const int32_t up = fades((uint32_t)since, 260) * 5 / 255, x = i * 41 + 20 - pan;
    const Art *a = friends[i];
    if (x > -21 && x < W + 21) place(px, a, a->frames > 1u && since < 240 ? 1u : 0u, x, 39 + (solo * 6 >> 8) - up, 160 + (solo * 90 >> 8) + loud / 8);
  }
  strip(px, &ground, 200 + pan / 2, 24 + (solo * 6 >> 8), 150, ALWAYS);
  const int32_t beat = (b >> 6) & 3;                    // hop, on every beat
  const int32_t hop = size_of(sn((uint32_t)b * 2u)) * 3 >> 14;
  const int32_t wild = b >= B(250) && b < B(255), low = 49 + (solo * 52 >> 8);       // LOUDER!!!
  if (wild) {
    const int32_t high = size_of(sn((uint32_t)b * 2u)) * 7 >> 14;
    place(px, &kouzy_poses, 11, 42, 48 - high, 256); mirror = 1; place(px, &cutiedot_poses, 11, 86, 48 - (7 - high), 256); mirror = 0;
  } else {
    if ((b >= B(210) && b < B(217)) || b >= B(255)) play(px, s, b, 46 + over, low);   // while she tells the story, and at the very end
    else if (!act(px, KOUZY, 46 + over, low, b, 256)) place(px, &kouzy_front, (uint32_t)beat, 46 + over, low - hop, 256);
    mirror = 1;
    if (!act(px, CUTIEDOT, 83 + over, low, b, 256)) place(px, &cutiedot_front, (uint32_t)((beat + 2) & 3), 83 + over, low - (3 - hop), 256);
    mirror = 0;
  }
  for (int32_t i = 0; i < 26; ++i) {                    // confetti
    const uint32_t h = hash((uint32_t)i, 91u); const int32_t y = (int32_t)(s->ms / (14u + (h & 7u)) + (h >> 6)) % 60 - 6, x = (int32_t)(h >> 12 & 127u) + (sn(s->ms / 2u + h) >> 12);
    if ((s->ms / 90u + h) & 3u) { add(px, x, y, 200); add(px, x + 1, y, 160); }
  }
  if (s->voice_since[15] < 700u && s->voice_loud[15] > 40u) {
    const uint32_t h = hash((s->ms - s->voice_since[15]) / 60u, 17u); const int32_t part = s->voice_since[15] * 256 / 700, zoom = 100 + part * 2;
    stretch(px, &effects, BURST_FX, 12 + (int32_t)(h % 104u), 14 + (20 * zoom >> 9), zoom, zoom, least((256 - part) * 2, 256));
  }
}

// ---- Good night ------------------------------------------------------------------------------
static int32_t slope(int32_t x) { return 33 + x * 11 / 64; }
static void seaside(uint8_t *px, const Sync *s, int32_t b) {
  const int32_t over = aside(b), t = (int32_t)(s->ms >> 8);
  strip(px, &dusk_sky, 30, 0, 200, ALWAYS); box(px, 0, 36, W, H, 60);
  heavens_above(px, b, 0);
  strip(px, &dusk_clouds, 271 + t / 3, 4, 110, ALWAYS);
  strip(px, &dusk_peaks, 268, -4, 170, ALWAYS);
  strip(px, &sea, 134 + (sn(s->ms / 9u) >> 13), 25, 220, ALWAYS);
  for (int32_t i = 0; i < 9; ++i) {                     // moonlight on the water
    const int32_t y = 27 + i * 2, w = 2 + i + (sn(s->ms / 2u + (uint32_t)i * 300u) >> 13);
    for (int32_t x = -w; x <= w; ++x) add(px, 106 + x + (sn(s->ms / 3u + (uint32_t)i * 200u) >> 13), y, 90);
  }
  strip(px, &hill, 44, 25, 256, ALWAYS);
  twinkles(px, s, 5, 20, 220);
  const int32_t come = between(b, B(255.5), B(263.5));
  if (come < 256) {                                     // they come along the hill, and sit down
    const int32_t x = -36 + (come * 86 >> 8); const uint32_t step = (uint32_t)(b >> 6);
    place(px, &kouzy_slope, 4u + (step >> 1 & 3u), x + over, slope(x) + 6, 256); place(px, &cutiedot_trot, (step + 3u) & 7u, x + 34 + over, slope(x + 34) + 6, 256);
  } else place(px, &together, b < B(269) ? 0u : b < B(273) ? 1u : b < B(275.7) ? 2u : 3u, 64 + over, 48, 256);   // Kou... zy.
}
static void asleep(uint8_t *px, const Sync *s, int32_t b) {
  const int32_t over = aside(b);
  strip(px, &sky_night, 90, 0, 170, ALWAYS);
  heavens_above(px, b, over / 2);
  strip(px, &trees_pink, 60, 8, 70, ALWAYS);
  strip(px, &ground, 238, 20, 130, ALWAYS);
  const int32_t breath = sn(s->ms / 4u) > 0 ? 1 : 0, other = sn(s->ms / 4u + 400u) > 0 ? 1 : 0;
  place(px, &kouzy_asleep, 0, 42 + over, 45 + breath, 220); place(px, &cutiedot_asleep, 0, 85 + over, 45 + other, 220);
  for (int32_t i = 0; i < 4; ++i) {                     // z
    const int32_t age = (int32_t)((s->ms + (uint32_t)i * 700u) % 2800u), x = over + (i & 1 ? 104 : 58) + (sn((uint32_t)age / 2u) >> 12), y = 14 - age / 220;
    if (y > -8) text(px, "z", x, y, 1, 220 - age / 16);
  }
  twinkles(px, s, 4, 20, 200);
  curtain(px, 256 - fade(b, B(287), B(288)), 190);
}

// ---- All of it -------------------------------------------------------------------------------
static const uint32_t starts[] FLASH = {0, 32, 48, 192, 256, 278, 1000};
static const Change ways[] = {{NONE, 0}, {BLEND, 3}, {IRIS, 2}, {STAR, 3}, {BLEND, 4}, {PAW, 4}};   // kind, beats
static void scene(uint8_t *px, const Sync *s, int32_t b, uint32_t part) {
  switch (part) {
    case 0: opening(px, s, b); break;
    case 1: gates(px, s, b); break;
    case 2: world(px, s, b); break;
    case 3: everyone(px, s, b); break;
    case 4: seaside(px, s, b); break;
    default: asleep(px, s, b);
  }
  demo_poll();
}
static int32_t off(const Sync *s) { return s->row256 >= 0xFFFFFF00u; }   // before the song, and between two times
void demo_picture(uint8_t *px, const Sync *s) {
  if (off(s)) { fill(px, 0); return; }
  const int32_t b = beat_now(s);
  uint32_t part = 0;
  while (b >= (int32_t)starts[part + 1u] * 256) ++part;
  const int32_t in = b - (int32_t)starts[part] * 256;
  const uint32_t kind = ways[part].kind; const int32_t long_ = ways[part].rows;
  if (in < long_ * 256) {
    scene(px, s, b, part - 1u);
    const uint32_t *from = (const uint32_t *)(const void *)px;
    for (uint32_t i = 0; i < W * H / 4u; ++i) old[i] = from[i];
    demo_poll();
    scene(px, s, b, part);
    change(px, kind, in / long_, 0);
  } else scene(px, s, b, part);
  script(px, b);
  shout(px, s, b);
  portrait(px, b);
  if (b < B(2)) dim(px, b / 2);
}
// The yellow rows: what they say, letter by letter, and every letter in the mood of whoever says it. They are the same in all
// planes, so nothing can be grey here: letters fade in and out as dots.
static void dot(uint32_t rows[16][4], int32_t x, int32_t y, int32_t see) {
  static const uint32_t order[4] FLASH = {0xA8288808u, 0x68E848C8u, 0x9818B838u, 0x58D878F8u};
  if (x < 0 || x >= W || y < 0 || y > 15 || see <= (int32_t)(order[y & 3] >> ((x & 3) * 8) & 255u)) return;
  rows[y][x >> 5] |= 0x80000000u >> (x & 31);
}
static int32_t bubble(const Say *s) {                    // how wide the frame around these words is
  int32_t n = 7 + 17;
  for (uint32_t i = 0, c; (c = byte_at(s->text, i)); ++i) n += (int32_t)(title_font[c - 32u][1] >> 24);
  return least(n, W);
}
void demo_scroller(uint32_t rows[16][4], const Sync *s) {
  for (uint32_t r = 0; r < 16u; ++r) for (uint32_t w = 0; w < 4u; ++w) rows[r][w] = 0;
  if (off(s)) return;
  const int32_t b = beat_now(s);
  const Say *say = saying(b);
  if (!say) return;
  const uint32_t style = say->look & 255u, large = say->look >> 8;
  int32_t edge = W, x = large ? 2 : say->who == NOBODY ? 2 : 7, y = large ? 0 : 4, n = 0;
  if (!large && say->who != NOBODY) {                   // a frame around the words, on the speaker's side; its middle stretches
    const uint32_t which = say->who == KOUZY ? 0u : say->who == VOICE ? 2u : 1u;
    int32_t wide = bubble(say);
    if (say->pages & 1u) { const int32_t before = bubble(say - 1); wide = before + ((wide - before) * smooth(least((b - (int32_t)say->from) * 3, 256)) >> 8); }
    wide = most(wide * arrive(say, b) >> 8, 12);
    const int32_t left = on_the_left(say, b) ? 0 : W - wide;
    x = left + 7; edge = left + wide - 5;                // the words stay inside while it grows
    for (int32_t j = 0; j < 16; ++j) for (int32_t k = 0; k < wide; ++k) {
      const uint32_t from = (uint32_t)(k < wide / 2 ? k : W - wide + k);
      if ((say->pages & 2u) && from > 114 && from < 124 && j > 2 && j < 14) continue;
      if ((byte_at(frame_text.data, (which * 16u + (uint32_t)j) * 128u + from) & 15u) > 7u) rows[j][(left + k) >> 5] |= 0x80000000u >> ((left + k) & 31);
    }
    if ((say->pages & 2u) && (int32_t)say->to - b < 700 && (b & 128)) for (int32_t j = 0; j < 3; ++j) for (int32_t k = -2 + j; k <= 2 - j; ++k) dot(rows, left + wide - 9 + k, 8 + j, 256);   // there is more
    demo_poll();
  }
  const int32_t end = least(((int32_t)say->to - b) * 2, 256);
  for (uint32_t i = 0, c; (c = byte_at(say->text, i)); ++i) {
    const int32_t age = b - (int32_t)say->from - n * (large ? 28 : 16);
    if (age < 0) break;
    if (large) {
      const int32_t wide = (int32_t)byte_at(letter_widths, c - 1u);
      Move m = move_letter(style, n, age, s->ms, style == DROP_TEXT ? 220 : 170);
      if (style != DROP_TEXT) m.y = most(-1, least(m.y, 1));
      if (c > 1u) for (int32_t j = 1; j < 17; ++j) for (int32_t k = 0; k <= wide; ++k) {
        const uint32_t p = byte_at(letters.data, ((c - 1u) * letters.h + (uint32_t)j) * letters.w + (uint32_t)k);
        if (p >= 0x80u && (p & 15u) > 7u) dot(rows, x + k + m.x, y + j - 1 + m.y, m.see * end >> 8);
      }
      x += wide; ++n; demo_poll();
      continue;
    }
    const uint32_t *glyph = title_font[c - 32u];
    if (c != ' ') {
      Move m = move_letter(style, n, age, s->ms, 150);
      if (style == SHAKE_TEXT) { m.x = 0; m.y = m.y / 2; }   // small letters must stay readable
      if (style != DROP_TEXT) m.y = most(-2, least(m.y, 2));
      for (int32_t k = 0; k < (int32_t)(glyph[1] >> 24); ++k) {
        const uint32_t bits = glyph[k >> 2] >> ((k & 3) * 8) & 255u;
        for (int32_t j = 0; j < 8; ++j) if (bits >> j & 1u && x + k + m.x < edge) dot(rows, x + k + m.x, y + j + m.y, m.see * end >> 8);
      }
      ++n;
    }
    x += (int32_t)(glyph[1] >> 24);
  }
}
