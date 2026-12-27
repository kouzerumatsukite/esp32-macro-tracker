// "Neon Tail", a demo for a 128x64 one-bit OLED that shows real greys. The song tells the story, so each part of it has a scene.
#include "draw.h"
#include "art.h"

static void head(uint8_t *px, uint32_t wink, int32_t x, int32_t y, int32_t zoom, int32_t light) { sprite(px, head_sprites, wink ? 48u * 48u : 0, 48, 48, x, y, zoom, light); }
static void runner(uint8_t *px, uint32_t step, int32_t x, int32_t y, int32_t zoom, int32_t light) { sprite(px, run_sprites, step % 6u * 48u * 32u, 48, 32, x, y, zoom, light); }

// ---- Rooftops --------------------------------------------------------------------------------
static void skyline(uint8_t *px, int32_t scroll, int32_t base, uint32_t seed, uint32_t wall, uint32_t light, uint32_t few) {
  for (int32_t x = 0; x < W; ++x) {
    if (!(x & 3)) demo_poll();
    const uint32_t at = (uint32_t)(x + scroll), block = at / 14u, u = at % 14u, h = hash(block, seed);
    const int32_t top = base - (int32_t)(h & 15u) - (u < 3u && (h & 64u) ? 3 : 0);
    for (int32_t y = most(top, 0); y < H; ++y) px[y * W + x] = (uint8_t)wall;
    if (u % 3u != 1u && u > 0u && u < 13u) for (int32_t y = top + 3; y < H; ++y)
      if ((y - top) % 4 < 2 && hash(block * 8u + u / 3u, seed + (uint32_t)(y - top) / 4u) % few == 0u) px[y * W + x] = (uint8_t)light;
  }
}
static int32_t roof(uint32_t k) { return 37 + (int32_t)(hash(k, 5u) % 6u); }
static void rooftops(uint8_t *px, const Sync *s) {
  const int32_t run = (int32_t)(s->row256 >> 5);        // 8 pixels a row, 128 for two beats: one roof
  sky(px, 6, 62, 40); stars(px, s->ms, run >> 7, 30, 200);
  moon(px, 100 - (int32_t)(s->ms >> 10), 14, 10);
  demo_poll();
  skyline(px, run >> 4, 36, 11u, 44, 120, 5u);
  skyline(px, (run >> 3) + 50, 45, 23u, 24, 190, 4u);
  for (int32_t x = 0; x < W; ++x) {
    const uint32_t at = (uint32_t)(x + (run >> 1)), u = at & 127u;
    if (u >= 100u) continue;
    const int32_t top = roof(at >> 7);
    for (int32_t y = top; y < H; ++y) px[y * W + x] = y == top ? 175 : y == top + 1 ? 70 : ((uint32_t)y * 5u + (y & 4 ? at : at + 4u)) % 8u == 0u ? 26 : 10;
    if (u > 60u && u < 67u) for (int32_t y = top - 7; y < top; ++y) px[y * W + x] = y == top - 7 ? 150 : 30;   // a chimney
  }
  const uint32_t at = (uint32_t)(run >> 1) + 40u, u = at & 127u, k = at >> 7;
  int32_t foot = roof(k);
  uint32_t step = s->row256 * 3u >> 8;
  if (u >= 86u || u < 14u) {                            // the jump from roof to roof
    const int32_t j = (int32_t)(u >= 86u ? u - 86u : u + 42u) * 256 / 56, from = roof(u >= 86u ? k : k - 1u), to = roof(u >= 86u ? k + 1u : k);
    foot = from + ((to - from) * j >> 8) - (52 * (j * (256 - j) >> 8) >> 8);
    step = 4u;
  } else if (u > 36u && u < 74u) { const int32_t j = (int32_t)(u - 36u) * 256 / 38; foot -= 44 * (j * (256 - j) >> 8) >> 8; step = 4u; }
  glow(px, 40 - 16, foot - 16, 14 + s->loud[HIT_LEAD] / 48, 90 + s->loud[HIT_LEAD] / 2);
  runner(px, step, 40, foot - 11, 206, 270);
  const int32_t title = (int32_t)s->ms - 5400;
  if (title > 0 && title < 5400) {
    const int32_t in = smooth(least(title / 2, (5400 - title) / 2)), w = (int32_t)text_width("NEON TAIL") * 2;
    text(px, "NEON TAIL", 64 - w / 2, 1 - (256 - in) * 24 / 256, 2, 255);
  }
}

// ---- Fire escape: a twister ------------------------------------------------------------------
static void twister(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), kick = fades(s->since[HIT_KICK], 200);
  const uint32_t fall = s->ms / 14u;
  for (uint32_t y = 0; y < H; ++y) {                    // the wall behind goes up, so we go down
    const uint32_t v = y + fall, line = v & 7u;
    for (uint32_t x = 0; x < W; ++x) *px++ = line == 0u || ((x + (v & 8u)) & 15u) == 0u ? 14 : 34 + (hash((x + (v & 8u)) >> 4, v >> 3) & 15u);
    demo_poll();
  }
  px -= W * H;
  demo_poll();
  const int32_t r = 19 + kick * 4 / 255;
  for (int32_t x = 0; x < W; ++x) {
    const uint32_t a = (uint32_t)((t >> 3) + (sn((uint32_t)(x * 3 + (t >> 4))) * (sn((uint32_t)(t >> 5)) >> 7) >> 13));
    const int32_t mid = 24 + (sn((uint32_t)(x * 4 + (t >> 3))) * 4 >> 14);
    for (int32_t y = most(mid + r + 3, 0); y < least(mid + r + 9, H); ++y) px[y * W + x] /= 2;
    for (uint32_t side = 0; side < 4u; ++side) {
      const int32_t y0 = mid * 256 + (sn(a + side * 256u) * r >> 6), y1 = mid * 256 + (sn(a + side * 256u + 256u) * r >> 6);
      if (y1 - y0 < 256) continue;
      const uint32_t *tile = side & 1u ? paw_tile : fox_tile;
      const int32_t dv = 64 * 65536 / (y1 - y0), shade = 70 + (y1 - y0) * 186 / (362 * r);
      int32_t y = (y0 + 255) >> 8, v = (y * 256 - y0) * dv >> 8;
      for (; y * 256 < y1 && y < H; ++y, v += dv) if (y >= 0)
        px[y * W + x] = (uint8_t)((int32_t)byte_at(tile, (uint32_t)least(v >> 8, 63) * 64u + (uint32_t)((x * 9 / 4 + (t >> 5)) & 63)) * shade >> 8);
    }
    if (x & 1) demo_poll();
  }
}

// ---- Wind-up: paws, turning faster and faster ------------------------------------------------
static void rotozoom(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), left = 128 * 256 - t;   // a part has 128 rows
  if (left < 8 * 256) {                                 // one empty beat: only the glasses
    fill(px, 0);
    head(px, left < 3 * 256, 64, 24, 256, 60 + (left < 6 * 256 ? 40 : 0));
    return;
  }
  const uint32_t a = (uint32_t)((t >> 6) + (t >> 9) * (t >> 9) / 6);
  const int32_t zoom = 210 + (sn((uint32_t)(t >> 4)) >> 7) + (left < 40 * 256 ? (40 * 256 - left) / 24 : 0);
  const int32_t c = cs(a) * zoom >> 14, d = sn(a) * zoom >> 14;
  int32_t u0 = -64 * c + 24 * d + (t << 1), v0 = -64 * d - 24 * c;
  for (int32_t y = 0; y < H; ++y, u0 -= d, v0 += c) {
    int32_t u = u0, v = v0;
    for (int32_t x = 0; x < W; ++x, u += c, v += d) {
      const uint32_t tu = (uint32_t)(u >> 8), tv = (uint32_t)(v >> 8), p = byte_at(paws_tile, (tv & 63u) * 64u + (tu & 63u));
      *px++ = (uint8_t)((tu ^ tv) & 32u ? p : p < 60u ? 105 : 255 - p);
    }
    demo_poll();
  }
  px -= W * H;
  flash(px, fades(s->since[HIT_SNARE], 160) / 6);
}

// ---- First drop: the tunnel ------------------------------------------------------------------
static void tunnel(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), bass = s->loud[HIT_BASS];
  const int32_t cx = 64 + (sn((uint32_t)(t >> 4)) * 24 >> 14), cy = 24 + (sn((uint32_t)(t * 3 >> 6) + 100u) * 12 >> 14);
  const uint32_t turn = (uint32_t)(t >> 7), fly = (uint32_t)(t >> 5) + (uint32_t)fades(s->since[HIT_KICK], 160) / 24u;
  const int32_t twist = sn((uint32_t)(t >> 6)) >> 8;
  for (int32_t y = 0; y < H; ++y) {
    const int32_t dy = y - cy, ay = dy < 0 ? -1 - dy : dy;
    for (int32_t x = 0; x < W; ++x) {
      const int32_t dx = x - cx, ax = dx < 0 ? -1 - dx : dx;
      const uint32_t m = tunnel_map[(uint32_t)(least(ay, 39) * 96 + least(ax, 95))];
      uint32_t ang = m & 255u;
      const uint32_t dep = m >> 8 & 255u;
      if (dx < 0) ang = 128u - ang;
      if (dy < 0) ang = 256u - ang;
      ang += turn + (uint32_t)((int32_t)dep * twist >> 7);
      const uint32_t p = byte_at(paws_tile, ((dep + fly) & 63u) * 64u + (ang * 2u & 63u));
      const uint32_t ring = ((dep + fly) >> 5 ^ ang >> 4) & 1u;
      *px++ = (uint8_t)((ring ? p : p < 60u ? 90u : 250u - p) * (m >> 16 & 255u) >> 8);
      if ((x & 31) == 31) demo_poll();
    }
  }
  px -= W * H;
  glow(px, cx, cy, 22, 60 + bass / 2);
  const int32_t near = 70 + smooth(t >> 7) * 110 / 256 + fades(s->since[HIT_KICK], 160) / 8;
  head(px, s->since[HIT_SNARE] < 140, 64 + (cx - 64) * 2 / 3, 24 + (cy - 24) / 2, near, 256);
}

// ---- Hook and Above the clouds: a landscape, one column at a time -----------------------------
static int32_t house(uint32_t bx, uint32_t by) {       // how high; 0 on the avenue
  if (bx - 40u < 2u) return 0;
  const uint32_t h = hash(bx, by);
  return 12 + (int32_t)(h & 31u) + ((h >> 8 & 3u) == 0u ? 26 : 0);
}
static void city(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), swing = sn((uint32_t)(t >> 5)), lead = -cs((uint32_t)(t >> 5)) >> 7;
  const int32_t lift = 34 + (sn((uint32_t)(t >> 6) + 700u) * 12 >> 14), tilt = 14, focus = 70;
  const int32_t camx = 41 * 24 * 256 + 2 * 256 + swing * 14 / 64, camy = t * 5 / 2;   // blocks are 24 wide, streets 5
  sky(px, 8, 120, 16); stars(px, s->ms, 0, 10, 200); moon(px, 92 + lead / 4, 8, 6);
  demo_poll();
  for (int32_t x = 0; x < W; ++x) {
    const int32_t dx = (x - 64) * 256 / focus - lead / 2;   // per 256 forward
    int32_t top = H, before = 0, z = 12 * 256;          // 24.8
    uint32_t steps = 0;
    while (z < 330 * 256 && top > 0) {
      const uint32_t wx = (uint32_t)(camx + (dx * (z >> 4) >> 4)) >> 8, wy = (uint32_t)(camy + z) >> 8;
      const uint32_t bx = wx / 24u, by = wy / 24u, u = wx - bx * 24u, v = wy - by * 24u;
      const int32_t street = u < 4u || v < 5u, h = street ? 0 : house(bx, by);
      const int32_t y = tilt + (lift - h) * (focus * 256) / z;
      if (y < top) {
        const int32_t fog = least(z >> 8, 330), wall = h > before, dh = z / focus;   // height per pixel, 24.8
        const uint32_t side = u <= 5u || u >= 22u, along = side ? v : u;
        int32_t up = lift * 256 - (top - 1 - tilt) * dh;
        for (int32_t yy = top - 1; yy >= most(y, 0); --yy, up += dh) {
          int32_t c;
          if (wall) {
            const uint32_t floor = (uint32_t)most(up, 0) >> 8;
            c = side ? 34 : 18;
            if (floor % 4u > 1u && along % 3u) c = hash(bx * 977u + along / 3u, by * 31u + floor / 4u + side) % 3u ? c + 12 : 170 + (int32_t)(hash(floor, along) & 63u);
          } else if (h) c = 62;                         // a roof
          else if (bx - 40u < 2u) c = bx == 41u && u < 2u ? (v & 8u ? 210 : 40) : bx == 40u && u == 8u ? 90 : bx == 41u && u == 16u ? 90 : 34;
          else c = 34;
          px[yy * W + x] = (uint8_t)(c + (112 - c) * fog / 400);
        }
        top = y;
      }
      before = h;
      z += 150 + (z >> 6) + (z >> 7);
      if ((++steps & 7u) == 0u) demo_poll();
    }
    demo_poll();
  }
  for (uint32_t i = 0; i < 6u; ++i) {                   // cars far below: lamps on the way
    const int32_t z = 330 - (int32_t)(((uint32_t)(camy >> 7) + i * 55u) % 330u), left = i & 1u;
    if (z < 24) continue;
    const int32_t wx = 41 * 24 + (left ? -10 : 12), x = 64 + (((wx * 256 - camx) / z + lead / 2) * focus >> 8), y = tilt + lift * focus / z;
    glow(px, x, y - 1, 2 + 90 / z, left ? 220 : 130); glow(px, x + 1 + 140 / z, y - 1, 2 + 90 / z, left ? 220 : 130);
  }
  const int32_t hop = size_of(sn(s->row256 >> 2)) * 7 >> 14, fx = 64 + (sn((uint32_t)(t >> 4)) * 18 >> 14);
  glow(px, fx - 16, 29 - hop, 14 + s->loud[HIT_LEAD] / 40, 110 + s->loud[HIT_LEAD] / 2);
  runner(px, s->row256 * 3u >> 8, fx, 33 - hop, 210, 270);
}
static void clouds(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), turn = sn((uint32_t)(t >> 7)) >> 6;
  const int32_t camy = t * 3 / 2, camx = t / 3, camh = 84 + (sn((uint32_t)(t >> 6)) * 8 >> 14), tilt = 20;
  sky(px, 4, 60, 24); stars(px, s->ms, turn / 16, 20, 256);
  const int32_t mx = 90 - turn / 6; moon(px, mx, 11, 9);
  demo_poll();
  for (int32_t x = 0; x < W; ++x) {
    const int32_t dx = (x - 64) * 3 + turn, shine = most(0, 40 - size_of(x - mx) * 2);
    int32_t top = H, z = 14 * 256;
    uint32_t steps = 0;
    while (z < 250 * 256 && top > 0) {
      const uint32_t wx = (uint32_t)(camx + (dx * (z >> 4) >> 4)), wy = (uint32_t)(camy + z), i = (wy >> 9 & 127u) * 128u + (wx >> 9 & 127u);
      const uint32_t m = cloud_map[i >> 1] >> ((i & 1u) * 16u), n = cloud_map[((i & ~127u) | ((i + 1u) & 127u)) >> 1] >> (((i + 1u) & 1u) * 16u);
      const int32_t f = (int32_t)(wx & 511u), h = (int32_t)((m & 255u) * (512u - (uint32_t)f) + (n & 255u) * (uint32_t)f) >> 7;   // * 4
      const int32_t y = tilt + (camh * 4 - h) * (11 * 256) / z;
      if (y < top) {
        const int32_t l = (int32_t)((m >> 8 & 255u) * (512u - (uint32_t)f) + (n >> 8 & 255u) * (uint32_t)f) >> 9, fog = z >> 8;
        const uint8_t c = (uint8_t)clip(l + (70 - l) * fog / 270 + shine * l / 128);
        for (int32_t yy = top - 1; yy >= most(y, 0); --yy) px[yy * W + x] = c;
        top = y;
      }
      z += 230 + (z >> 5);
      if ((++steps & 7u) == 0u) demo_poll();
    }
    if ((x & 3) == 3) demo_poll();
  }
  const int32_t fx = 46 + (sn((uint32_t)(t >> 6)) * 14 >> 14), fy = 26 + (sn((uint32_t)(t >> 4)) * 5 >> 14);
  glow(px, fx - 19, fy - 3, 18 + s->loud[HIT_LEAD] / 24, 120 + s->loud[HIT_LEAD] / 2);
  runner(px, 3u + ((uint32_t)t >> 11 & 1u), fx, fy, 256, 256);
}

// ---- Running again: dots that become things --------------------------------------------------
static void dots(uint8_t *px, const Sync *s, uint32_t from) {
  static const uint32_t order[] FLASH = {0, 1, 2, 3, 0, 4, 4, 4, 4};
  const int32_t t = (int32_t)(s->row256 - from), kick = fades(s->since[HIT_KICK], 200);
  const uint32_t part = (uint32_t)t / (32u * 256u) % 8u;            // 32 rows = 4 beats each
  const int32_t into = t % (32 * 256), last = 256 * 256 - t;
  if (last < 8 * 256) { fill(px, 0); head(px, last < 3 * 256, 64, 24, 256, 60 + (last < 6 * 256 ? 40 : 0)); return; }
  for (int32_t y = 0; y < H; ++y) {                     // a floor of light
    const int32_t v = y < 34 ? 10 : 10 + (y - 34) * 4;
    for (int32_t x = 0; x < W; ++x) *px++ = (uint8_t)(v * (150 - size_of(x - 64)) >> 7);
  }
  px -= W * H;
  glow(px, 64, 23, 40, 40 + kick / 5);
  demo_poll();
  const uint32_t face = part >= 5u, a = (uint32_t)(t >> 5), swing = (uint32_t)((sn((uint32_t)(t >> 4)) * 100 >> 14));
  const uint32_t turn = face ? swing : part == 0u || part == 4u ? a : (uint32_t)((into >> 3) + 512);   // things face us in the middle of their time
  const int32_t c = cs(turn), d = sn(turn), e = cs((uint32_t)(sn(a) >> 8)), f = sn((uint32_t)(sn(a) >> 8));
  const uint32_t was = part ? order[part - 1u] : 0u, is = order[part];
  const int32_t suck = last < 24 * 256 ? smooth((last - 8 * 256) / 16) : 256, size = (part == 7u ? 132 : part >= 5u ? 118 : 112) + kick / 14;
  for (uint32_t i = 0; i < DOTS; ++i) {
    const uint32_t p = dot_shapes[was * DOTS + i], q = dot_shapes[is * DOTS + i];
    const int32_t m = part ? smooth(into / 8 - (int32_t)(i & 127u)) : 256;
    const int32_t x = (int8_t)p + (((int8_t)q - (int8_t)p) * m >> 8), y = (int8_t)(p >> 8) + (((int8_t)(q >> 8) - (int8_t)(p >> 8)) * m >> 8);
    const int32_t z = (int8_t)(p >> 16) + (((int8_t)(q >> 16) - (int8_t)(p >> 16)) * m >> 8), l = (int32_t)(p >> 24) + (((int32_t)(q >> 24) - (int32_t)(p >> 24)) * m >> 8);
    const int32_t away = m * (256 - m) >> 9;            // on the way they swarm out
    const int32_t x1 = (x * c + z * d) >> 10, z1 = (z * c - x * d) >> 10, y1 = (y * e - z1 / 16 * f) >> 10, z2 = (z1 * e / 16 + y * f) >> 10;   // * 16, z2 * 16... of one turn
    const int32_t depth = 330 * 16 + (z2 >> 0) / 1, k = size * 330 / 100 * 16 * 256 / depth;
    const int32_t h = (int32_t)(hash(i, 3u) >> 1);
    int32_t sx = (x1 * k >> 8) * 5 + ((h & 255) - 128) * away / 8, sy = (y1 * k >> 8) * 5 + ((h >> 8 & 255) - 128) * away / 12;
    sx = 64 * 256 + (sx * suck >> 8); sy = 23 * 256 + (sy * suck >> 8);
    const int32_t light = clip(l * (260 - (z2 / 16) * 2) / 260 + 10);
    const int32_t ix = sx >> 8, iy = sy >> 8, fx = sx & 255, fy = sy & 255;
    for (int32_t j = 0; j < 3; ++j) for (int32_t g = 0; g < 3; ++g) {   // two pixels wide, on fractions of pixels: greys make it smooth
      const int32_t w = (j == 0 ? 256 - fy : j == 1 ? 256 : fy) * (g == 0 ? 256 - fx : g == 1 ? 256 : fx) >> 8;
      const int32_t xx = ix + g - 1, yy = iy + j - 1;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      uint8_t *o = &px[yy * W + xx]; const int32_t v = light * w >> 8;
      if (v > *o) *o = (uint8_t)v;
    }
    if (i & 1u) demo_poll();
  }
}

// ---- Second drop: the mirror ball ------------------------------------------------------------
static void crowd(uint8_t *px, const Sync *s) {         // ears in front of us, hopping
  for (int32_t x = 0; x < W; ++x) {
    if (!(x & 7)) demo_poll();
    const uint32_t k = (uint32_t)(x + 6) / 20u; const int32_t u = (x + 6) % 20 - 10, a = size_of(u);
    const int32_t hop = size_of(sn((s->row256 >> 2) + (hash(k, 9u) & 127u))) * 4 >> 14;
    const int32_t y = 45 - hop + (a < 2 ? 1 : a <= 6 ? -(a - 2) * 3 / 2 : (a - 6) * 3 - 6);
    for (int32_t yy = most(y, 0); yy < H; ++yy) px[yy * W + x] = yy == y ? 70 : 6;
  }
}
static void ball(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), slow = t >= 128 * 256, kick = fades(s->since[HIT_KICK], 200);
  const int32_t grow = slow ? smooth((t - 128 * 256) >> 5) : 0;
  const int32_t r = 19 + (grow * 21 >> 8) + (slow ? 0 : kick / 128), cx = 64, cy = slow ? 20 + (grow * 6 >> 8) : 20;
  const uint32_t turn = (uint32_t)(slow ? 128 * 4 + ((t - 128 * 256) >> 7) : t >> 6);
  for (int32_t y = 0; y < H; ++y, demo_poll()) for (int32_t x = 0; x < W; ++x) *px++ = (uint8_t)(18 + (47 - y) / 3 + kick / 16);
  px -= W * H;
  demo_poll();
  for (int32_t k = 0; k < 32; ++k) {                    // where the light of the little mirrors lands on the wall
    const uint32_t lon = (uint32_t)k * 32u + (turn << 3 & 31u); const int32_t c = cs(lon);
    if (c < 3600) continue;
    for (int32_t j = -3; j <= 3; ++j) {
      const int32_t sx = cx + sn(lon) * 34 / c, sy = cy + sn((uint32_t)(j * 40 + 20)) * 30 / (c >> 1) / 1;
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
      glow(px, sx, sy, 4, 70 + (int32_t)(hash((uint32_t)k + (turn << 3 >> 5), (uint32_t)j) & 127u) + kick / 4);
    }
    if (k & 1) demo_poll();
  }
  for (int32_t y = 0; y < cy - r; ++y) px[y * W + cx] = 160;
  const int32_t step = 48 * 256 / r;
  for (int32_t y = most(cy - r, 0); y < least(cy + r, H); ++y) {
    const int32_t dy = y - cy, ay = dy < 0 ? -1 - dy : dy;
    for (int32_t x = most(cx - r, 0); x < least(cx + r, W); ++x) {
      const int32_t dx = x - cx, ax = dx < 0 ? -1 - dx : dx;
      const uint32_t m = ball_map[(uint32_t)(least((ay * step + step / 2) >> 8, 47) * 48 + least((ax * step + step / 2) >> 8, 47))];
      const int32_t cover = (int32_t)(m >> 24);
      if (!cover) continue;
      const int32_t lon = dx < 0 ? -1 - (int32_t)(m & 255u) : (int32_t)(m & 255u), lat = dy < 0 ? -1 - (int32_t)(m >> 8 & 255u) : (int32_t)(m >> 8 & 255u);
      const uint32_t tu = (uint32_t)lon + turn, tv = (uint32_t)(lat + 64), id = hash(tu >> 3 & 31u, tv >> 3);
      const int32_t iu = (int32_t)(tu & 7u) - 4, iv = (int32_t)(tv & 7u) - 4;
      // Every mirror shows its own piece of what is in front of the ball: us.
      const int32_t ru = (slow ? lon - iu / 2 : lon) * 5 / 4 + (slow ? (int32_t)(id & 3u) - 1 : 0) + 32, rv = (slow ? lat - iv / 2 : lat) * 5 / 4 + (slow ? (int32_t)(id >> 2 & 3u) - 1 : 0) + 30;
      int32_t v = ru > 2 && ru < 61 && rv > 2 && rv < 61 ? (int32_t)byte_at(fox_tile, (uint32_t)(rv * 64 + ru)) : 40 + (int32_t)(id >> 4 & 127u);
      if (v == 51) v = 40 + (int32_t)(id >> 4 & 63u);
      v = v * (110 + (int32_t)(m >> 16 & 255u) * 6 / 7) >> 8;
      if (iu == -4 || iv == -4) v = v * (slow ? 5 : 7) / 8;
      if (((id >> 12) + (turn >> 1)) % 29u == 0u) v = 255;
      uint8_t *o = &px[y * W + x]; *o = (uint8_t)(*o + (clip(v) - *o) * cover / 255);
      if ((x & 7) == 7) demo_poll();
    }
  }
  if (!slow) {
    const int32_t hop = size_of(sn(s->row256 >> 2)) * 6 >> 14, wink = s->since[HIT_SNARE] < 170;
    head(px, (uint32_t)wink, 19, 32 - hop, 170, 256); head(px, (uint32_t)wink, 109, 26 + hop, 170, 256);
  }
  crowd(px, s);
}

// ---- Up a tone: the last run -----------------------------------------------------------------
static void sunset(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), kick = fades(s->since[HIT_KICK], 200), horizon = 27, run = t * 3 >> 4;
  sky(px, 14, 90, horizon); stars(px, s->ms, 0, 14, 160);
  glow(px, 64, 20, 46, 70 + kick / 4);
  demo_poll();
  for (int32_t y = 2; y < horizon; ++y) {               // the sun, cut into slices
    const int32_t dy = y - 20, gap = y > 11 && ((y * 4 + (int32_t)(s->ms >> 6)) & 15) < y - 10;
    if (gap) continue;
    for (int32_t x = 45; x < 84; ++x) {
      const int32_t in = 18 * 18 - (x - 64) * (x - 64) - dy * dy;
      if (in > 0) { uint8_t *o = &px[y * W + x]; *o = (uint8_t)(*o + (255 - y * 3 - *o) * least(in * 14, 256) / 256); }
    }
  }
  for (int32_t x = 0; x < W; ++x) {                     // mountains, far away
    const uint32_t at = (uint32_t)(x + (run >> 6)), k = at / 12u, u = at % 12u;
    const int32_t a = (int32_t)(hash(k, 40u) % 9u), b = (int32_t)(hash(k + 1u, 40u) % 9u), h = a + (b - a) * (int32_t)u / 12 + (size_of(x - 64) > 34 ? 3 : 0);
    for (int32_t y = horizon - h; y < horizon; ++y) px[y * W + x] = y == horizon - h ? 120 : 22;
  }
  for (int32_t y = horizon; y < H; ++y) {               // the floor; we look at it from the side, so only the lines across move
    const int32_t near = (y - horizon) * 2 + 1, z = 65536 / near;   // distance
    const int32_t deep = z >> 5, thick = (z / near >> 4) + 24;
    const int32_t line = y > horizon + 2 && (deep & 255) < least(thick, 200) ? 110 : 0;
    int32_t u = (run << 8) - 64 * z / 5;
    const int32_t du = z / 5, bright = du > 4096 ? 0 : 60 + near * 4, w = du + 512;
    for (int32_t x = 0; x < W; ++x, u += du) {
      const int32_t m = u & 8191;
      int32_t v = 12 + near / 2 + (m < w ? bright * (w - m < 256 ? w - m : m < 256 ? m : 256) >> 8 : 0) + line + (size_of(x - 64) < 20 ? kick / 9 + 10 : 0);
      px[y * W + x] = (uint8_t)clip(v);
    }
    demo_poll();
  }
  demo_poll();
  for (uint32_t i = 0; i < 7u; ++i) {                   // stars that fall towards the fox and stay behind
    const uint32_t h = hash(i, 8u); const int32_t x = 160 - (int32_t)(((uint32_t)run * (2u + (h & 1u)) / 3u + h % 230u) % 230u), y = 3 + (int32_t)(h >> 8) % 20;
    for (int32_t k = 0; k < 14; ++k) add(px, x + k, y - k / 4, 200 - k * 14);
  }
  const uint32_t friends = t >= 128 * 256 ? 3u : 1u;
  for (uint32_t i = friends; i--;) {
    const uint32_t beat = (s->row256 + i * 700u) & 4095u; const int32_t j = (int32_t)beat / 16, hop = beat < 2800u ? 0 : (int32_t)((beat - 2800u) * (4096u - beat) >> 15);
    (void)j;
    const int32_t come = smooth(((t - 128 * 256) >> 4) - (int32_t)i * 50), x = i == 0u ? 64 + (friends > 1u ? 18 * come / 256 : 0) : i == 1u ? -30 + come * 74 / 256 : -40 + come * 50 / 256 ;
    const int32_t y = 32 - hop + (i == 1u ? 2 : i == 2u ? -3 : 0);
    glow(px, x - 19, y - 4, 16 + s->loud[HIT_LEAD] / 40, (i ? 50 : 100) + s->loud[HIT_LEAD] / 3);
    runner(px, hop > 3 ? 4u : (s->row256 * 3u >> 8) + i * 2u, x, y, i == 2u ? 210 : 256, i == 0u ? 256 : i == 1u ? 120 : 330);
  }
}

// ---- Around the corner, and gone -------------------------------------------------------------
static void corner(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), rows = t >> 8;
  const int32_t x = -30 + (t >> 7);                     // the fox crosses the picture in five beats
  const int32_t gone = smooth((rows - 78) * 3);
  sky(px, 10, 40, 40); stars(px, s->ms, 0, 26, 160);
  skyline(px, 9, 32, 31u, 26, 130, 6u);
  box(px, 0, 42, W, 48, 46); box(px, 0, 42, W, 43, 90);
  glow(px, 40, 10, 26, 120); box(px, 39, 12, 41, 42, 20); box(px, 36, 9, 45, 12, 20); box(px, 37, 11, 44, 13, 255);
  for (int32_t y = 43; y < H; ++y) for (int32_t xx = 12; xx < 70; ++xx) add(px, xx, y, most(0, 90 - size_of(xx - 40) * 3));
  demo_poll();
  const int32_t shine = (rows > 128 ? 0 : 150 - gone * 150 / 256) + s->loud[HIT_LEAD] / 6;
  if (shine > 0) glow(px, x - 19, 28, 24, shine);
  if (x < 150) runner(px, s->row256 * 3u >> 8, x, 31, 256, 256);
  for (int32_t y = 0; y < H; ++y) for (int32_t xx = 86; xx < W; ++xx) {   // the corner house in front of him
    const uint32_t line = (uint32_t)y & 7u, u = (uint32_t)xx + ((uint32_t)y & 8u);
    int32_t v = line == 0u || (u & 15u) == 0u ? 12 : 30 + (int32_t)(hash(u >> 4, (uint32_t)y >> 3) & 7u);
    if (xx == 86) v = 95;
    px[y * W + xx] = (uint8_t)clip(v + most(0, (x > 60 && x < 130 ? 40 : 0) - (xx - 86) * 3));
  }
  box(px, 100, 12, 118, 30, 14); box(px, 102, 14, 116, 28, rows > 40 && rows < 104 ? 210 : 40); box(px, 108, 14, 110, 28, 14); box(px, 102, 20, 116, 22, 14);
  if (rows > 40 && rows < 104) for (int32_t i = 0; i < 9; ++i) { static const uint32_t cat[] FLASH = {0x41, 0x63, 0x7F, 0x7F, 0x7F, 0x3E, 0x3E, 0x7F, 0x7F}; for (int32_t k = 0; k < 7; ++k) if (cat[i] >> k & 1u) px[(19 + i) * W + 109 + k] = 14; }   // somebody's cat looks out
}
static void ending(uint8_t *px, const Sync *s, uint32_t from) {
  const int32_t t = (int32_t)(s->row256 - from), rise = smooth(t >> 6), fade = 256 - smooth((t - 100 * 256) >> 5);
  sky(px, 6, 34, 48); stars(px, s->ms, 0, 40, 100 + rise / 2);
  skyline(px, 9, 46, 31u, 16, 90, 9u);
  const int32_t x = 96 - (rise * 32 >> 8), y = 40 - (rise * 24 >> 8);   // the light of the tail goes up and becomes a star
  glow(px, x, y, 12 + rise / 16, 150);
  for (int32_t k = 0; k < 9; ++k) { const int32_t v = (220 - k * 24) * rise >> 8; add(px, x + k, y, v); add(px, x - k, y, v); add(px, x, y + k, v); add(px, x, y - k, v); }
  disc(px, x, y, 3, 255);
  dim(px, fade);
}

// ---- From one scene to the next --------------------------------------------------------------
static Change change_into(uint32_t part) {
  switch (part) {
    case 2: return (Change){FALL, 12};                  // down from the roofs
    case 3: return (Change){TILES, 10};
    case 4: return (Change){IRIS, 8};                   // out of the dark, between the glasses
    case 6: return (Change){PAW, 10};
    case 8: return (Change){RISE, 24};                  // up through the clouds
    case 10: return (Change){DISSOLVE, 16};
    case 12: return (Change){MIRRORS, 12};
    case 14: return (Change){STAR, 10};
    case 16: return (Change){WIPE, 14};                  // he pulls the night behind him
    case 17: return (Change){BLEND, 32};
    default: return (Change){NONE, 0};
  }
}

static void scene(uint8_t *px, const Sync *s, uint32_t part) {
  switch (part) {
    case 0: case 1: rooftops(px, s); break;
    case 2: twister(px, s, 2u << 15); break;
    case 3: rotozoom(px, s, 3u << 15); break;
    case 4: case 5: tunnel(px, s, 4u << 15); break;
    case 6: case 7: city(px, s, 6u << 15); break;
    case 8: case 9: clouds(px, s, 8u << 15); break;
    case 10: case 11: dots(px, s, 10u << 15); break;
    case 12: case 13: ball(px, s, 12u << 15); break;
    case 14: case 15: sunset(px, s, 14u << 15); break;
    case 16: corner(px, s, 16u << 15); break;
    case 17: ending(px, s, 17u << 15); break;
    default: fill(px, 0);
  }
  demo_poll();
}
void demo_picture(uint8_t *px, const Sync *s) {
  const uint32_t part = s->row256 >> 15;
  const int32_t in = (int32_t)(s->row256 & 32767u);
  const Change c = change_into(part);
  if (in < c.rows * 256) {
    scene(px, s, part - 1u);
    const uint32_t *from = (const uint32_t *)(const void *)px;
    for (uint32_t i = 0; i < W * H / 4u; ++i) old[i] = from[i];
    demo_poll();
    scene(px, s, part);
    const int32_t fox = -44 + in / c.rows * 250 / 256;
    change(px, c.kind, in / c.rows, fox - 16);
    if (c.kind == WIPE) { glow(px, fox - 30, 18, 30, 150); runner(px, s->row256 * 3u >> 8, fox, 24, 420, 256); }
  } else scene(px, s, part);
  if (part == 0u && in < 16 * 256) dim(px, in >> 4);
}

// ---- The scroller ----------------------------------------------------------------------------
static const char story[] FLASH __attribute__((aligned(4))) =
  "KOUZY, CUTIEDOT AND CLAUDE PRESENT      NEON TAIL      a demo for a chip with no sound chip, no graphics chip and no operating system      "
  "all the greys are real: a black and white OLED, its light turned up and down, picture by picture, faster than you can see      "
  "four voices from one pin, a new sound sample 48000 times a second, and still time left to draw a fox      "
  "above the clouds it is quiet      "
  "hello to everyone who writes songs in the ESP32 Macro Tracker      hello to everyone who still counts clock cycles      "
  "dance!      the last run, and now his friends come too      "
  "only the tail was glowing      thank you for watching <3\0\0\0";
void demo_scroller(uint32_t rows[16][4], const Sync *s) {
  static uint32_t length;                               // in font columns
  const uint32_t *words = (const uint32_t *)(const void *)story;
  if (!length) for (uint32_t i = 0; byte_at(words, i); ++i) length += title_font[byte_at(words, i) - 32u][1] >> 24;
  for (uint32_t r = 0; r < 16u; ++r) for (uint32_t w = 0; w < 4u; ++w) rows[r][w] = 0;
  int32_t x = 128 - (int32_t)((s->ms >> 4) * (length * 2u + 128u) / (95000u >> 4));   // the whole story takes as long as the song
  for (uint32_t i = 0, c; x < 128 && (c = byte_at(words, i)); ++i) {
    const uint32_t *glyph = title_font[c - 32u];
    const int32_t columns = (int32_t)(glyph[1] >> 24);
    if (x + columns * 2 > 0) for (int32_t k = 0; k < columns; ++k) {
      const uint32_t bits = glyph[k >> 2] >> ((k & 3) * 8) & 255u;
      for (int32_t d = 0; d < 2; ++d) {
        const int32_t at = x + k * 2 + d;
        if (at < 0 || at >= 128) continue;
        for (uint32_t r = 0; r < 8u; ++r) if (bits >> r & 1u) {
          rows[r * 2u][at >> 5] |= 0x80000000u >> (at & 31); rows[r * 2u + 1u][at >> 5] |= 0x80000000u >> (at & 31);
        }
      }
    }
    x += columns * 2;
  }
}
