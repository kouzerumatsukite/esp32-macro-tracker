// Finds the 32-bit words of the 1-bit output (src/pdm_words.h). Runs for a few seconds on a PC:
//   gcc -O2 pdm-words.c -lm -o /tmp/pdm-words && /tmp/pdm-words > ../src/pdm_words.h
//
// The encoder keeps three running sums of the error the pin still owes: d = sum of (x - bit),
// e = sum of d, z = sum of e. A word changes them by S0, S1 and S2, which only depend on the word.
// The encoder takes the S0 and S1 nearest to what it owes, then the nearest S2 in steps of STEP.
// For each such triple this program finds the word that keeps e smallest on the way, for the most
// likely d, e and x at its start. Negative S0 are left out: flipping all bits flips all three sums.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

enum { L = 32, STEP = 16, T1 = L * (L + 1) / 2, T2 = L * (L + 1) * (L + 2) / 6 };
enum { S0_MAX = 26, N1 = 17, N2 = 16 };                    // table size: every sum that can come up
enum { ND = 10, NE = 10, NZ = 80 };                        // size of the search grid
static float cost[33][ND][NE][NZ];
static uint8_t from[33][ND][NE][NZ];

// Most likely d, e and x at the start of a word with these sums, if everything left over is about +-1.
static void likely(double s0, double s1, double s2, int with_s2, double *out) {
  const double row[5][4] = {{1, 0, 0, 0}, {0, 1, 0, 0}, {1, 0, L, s0}, {L, 1, T1, s1}, {T1, L, T2, s2}};
  double m[3][4] = {{1e-9, 0, 0, 0}, {0, 1e-9, 0, 0}, {0, 0, 1e-9, 0}};
  for (int q = 0; q < 5; ++q) {
    const double w = q < 4 ? 1 : with_s2 ? 1 / (1 + STEP * STEP / 4.0) : 0;
    for (int a = 0; a < 3; ++a) for (int b = 0; b < 4; ++b) m[a][b] += w * row[q][a] * row[q][b];
  }
  for (int a = 0; a < 3; ++a) {
    const double p = m[a][a];
    for (int b = a; b < 4; ++b) m[a][b] /= p;
    for (int q = 0; q < 3; ++q) if (q != a) { const double f = m[q][a]; for (int b = a; b < 4; ++b) m[q][b] -= f * m[a][b]; }
  }
  for (int a = 0; a < 3; ++a) out[a] = m[a][3];
}

typedef struct { double e; int d0, e0, z0; } Window;     // the ideal e, and where the search grid begins
static Window window(const double *s, int k) {
  const double d = s[0] + s[2] * k, e = s[1] + s[0] * k + s[2] * k * (k + 1) / 2;
  const double z = s[1] * k + s[0] * k * (k + 1) / 2 + s[2] * k * (k + 1.0) * (k + 2) / 6;
  return (Window){e, (int)floor(d / 2) * 2 + (k & 1) - ND, (int)floor(e) - NE / 2, (int)floor(z) - NZ / 2};
}
static int find(int s0, int s1, int s2, uint32_t *word) {
  double s[3]; likely(s0, s1, s2, 1, s);
  for (int k = 0; k <= L; ++k) for (float *p = &cost[k][0][0][0], *end = p + ND * NE * NZ; p < end; ++p) *p = 1e30f;
  Window a = window(s, 0);
  if (a.d0 & 1 || a.d0 > 0 || a.d0 <= -2 * ND || a.e0 > 0 || a.e0 <= -NE || a.z0 > 0 || a.z0 <= -NZ) return 0;
  cost[0][-a.d0 / 2][-a.e0][-a.z0] = 0;
  for (int k = 1; k <= L; ++k) {
    const Window b = window(s, k);
    for (int u = 0; u < ND; ++u) for (int v = 0; v < NE; ++v) for (int w = 0; w < NZ; ++w) {
      const float before = cost[k - 1][u][v][w];
      if (before > 1e29f) continue;
      for (int bit = 0; bit < 2; ++bit) {
        const int d = a.d0 + 2 * u + (bit ? 1 : -1), e = a.e0 + v + d, z = a.z0 + w + e;
        const int U = (d - b.d0) >> 1, V = e - b.e0, W = z - b.z0;
        if (U < 0 || U >= ND || V < 0 || V >= NE || W < 0 || W >= NZ) continue;
        const float c = before + (float)((b.e - e) * (b.e - e));
        if (c < cost[k][U][V][W]) { cost[k][U][V][W] = c; from[k][U][V][W] = (uint8_t)bit; }
      }
    }
    a = b;
  }
  const int U = (s0 - a.d0) >> 1, V = s1 - a.e0, W = s2 - a.z0;
  if (U < 0 || U >= ND || V < 0 || V >= NE || W < 0 || W >= NZ || cost[L][U][V][W] > 1e29f) return 0;
  uint32_t r = 0;
  for (int k = L; k >= 1; --k) {
    const Window b = window(s, k);
    const int bit = from[k][(s0 - b.d0) >> 1][s1 - b.e0][s2 - b.z0];
    r |= (uint32_t)bit << (L - k);
    s2 -= s1; s1 -= s0; s0 -= bit ? 1 : -1;
  }
  *word = r;
  return 1;
}

int main(void) {
  double a[3], b[3];
  likely(1, 0, 0, 0, a); likely(0, 1, 0, 0, b);          // the middle S2 is a sum of these two
  const int from0 = (int)lrint((L * a[1] + T1 * a[0] + T2 * a[2]) * 65536), from1 = (int)lrint((L * b[1] + T1 * b[0] + T2 * b[2]) * 65536);
  printf("// Made by tools/pdm-words.c: do not edit.\n// S0 / 2 = 0 to %d, S1 / 2 = middle %d to %d, S2 = middle %d to %d in steps of %d.\n"
         "// W(a, b): a has an even number of steps, so a build with little RAM can use those only.\n"
         "#ifndef PDM_S0\n#define PDM_S0 %d\n#define PDM_S1 %d\n#define PDM_S2 %d\n#define PDM_MIDDLE0 (%d)\n#define PDM_MIDDLE1 %d\n#else\n",
         S0_MAX / 2, 1 - N1, N1, -N2 * STEP, (N2 - 1) * STEP, STEP, S0_MAX / 2 + 1, 2 * N1, 2 * N2, from0, from1);
  int holes = 0;
  for (int s0 = 0; s0 <= S0_MAX; s0 += 2) for (int j = 1 - N1; j <= N1; ++j) {
    const int s1 = ((L + 1) * (s0 / 2) & ~1) + 2 * j;     // even, like every S1
    const int middle = (from0 * (s0 / 2) + from1 * (s1 / 2) + 32768) >> 16;
    uint32_t w[2 * N2]; int ok[2 * N2], any = 0;
    for (int k = 0; k < 2 * N2; ++k) { ok[k] = find(s0, s1, 2 * middle + (k - N2) * STEP, &w[k]); any |= ok[k]; }
    for (int k = 0; k < 2 * N2; ++k) if (!ok[k]) {        // no such word: the nearest one
      ++holes; w[k] = 0;
      for (int r = 1; any && r < 2 * N2; ++r) {
        if (k - r >= 0 && ok[k - r]) { w[k] = w[k - r]; break; }
        if (k + r < 2 * N2 && ok[k + r]) { w[k] = w[k + r]; break; }
      }
    }
    for (int k = 0; k < 2 * N2; k += 2) printf("W(%u,%u)%s", w[k], w[k + 1], k + 2 < 2 * N2 ? "" : "\n");
  }
  printf("#endif\n");
  fprintf(stderr, "%d words, %d of them stand in for one that does not exist\n", (S0_MAX / 2 + 1) * 4 * N1 * N2, holes);
  return 0;
}
