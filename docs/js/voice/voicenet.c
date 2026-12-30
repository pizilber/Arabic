// The inner loop of voicenet.js, four numbers at a time. Its machine code stands there as CORE, made with
//   clang --target=wasm32 -msimd128 -Os -nostdlib -Wl,--no-entry,--import-memory,--strip-all -o core.wasm voicenet.c && base64 -w0 core.wasm
#include <wasm_simd128.h>

// One layer: every number of y comes from three points of x that are "far" apart, and from all "in" channels of each.
// x and y are laid out [moment][band, with an empty one at each end][channel]
__attribute__((export_name("layer")))
void layer(const float *x, const float *w, const float *b, float *y, int moments, int bands, int in, int out, int far, int last) {
  for (int t = 0; t < moments; t++) for (int f = 0; f < bands; f++) {
    const float *p = x + (t * (bands + 2) + f) * in, *v = w;
    float *q = y + (t * (bands + 2) + f + 1) * out;
    for (int c = 0; c < out; c++, v += 3 * in) {
      v128_t s = wasm_f32x4_const_splat(0), r = s, u = s;
      for (int k = 0; k < in; k += 4) {
        s = wasm_f32x4_add(s, wasm_f32x4_mul(wasm_v128_load(p + k), wasm_v128_load(v + k)));
        r = wasm_f32x4_add(r, wasm_f32x4_mul(wasm_v128_load(p + far + k), wasm_v128_load(v + in + k)));
        u = wasm_f32x4_add(u, wasm_f32x4_mul(wasm_v128_load(p + 2 * far + k), wasm_v128_load(v + 2 * in + k)));
      }
      s = wasm_f32x4_add(wasm_f32x4_add(s, r), u);
      s = wasm_f32x4_add(s, wasm_i32x4_shuffle(s, s, 2, 3, 0, 1));
      const float z = b[c] + wasm_f32x4_extract_lane(s, 0) + wasm_f32x4_extract_lane(s, 1);
      q[c] = last || z > 0 ? z : z > -2 ? .2f * z : -.4f;
    }
  }
}
