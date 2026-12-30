// A made-up camera frame: a card (maybe sleeved) lying a little crooked on a busy table, under a bad lamp.
const E = require('./core.js'), A = require('./augment.js');
function inv(H) { const a = [H[0], H[1], H[2], H[3], H[4], H[5], H[6], H[7], 1]; const d = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]); return [(a[4] * a[8] - a[5] * a[7]) / d, (a[2] * a[7] - a[1] * a[8]) / d, (a[1] * a[5] - a[2] * a[4]) / d, (a[5] * a[6] - a[3] * a[8]) / d, (a[0] * a[8] - a[2] * a[6]) / d, (a[2] * a[3] - a[0] * a[5]) / d, (a[3] * a[7] - a[4] * a[6]) / d, (a[1] * a[6] - a[0] * a[7]) / d, (a[0] * a[4] - a[1] * a[3]) / d]; }
function samp(im, x, y, o) { x = Math.max(0, Math.min(im.w - 1.001, x)); y = Math.max(0, Math.min(im.h - 1.001, y)); const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = (iy * im.w + ix) * 4, j = i + im.w * 4; for (let c = 0; c < 3; c++) o[c] = (im.d[i + c] * (1 - fx) + im.d[i + 4 + c] * fx) * (1 - fy) + (im.d[j + c] * (1 - fx) + im.d[j + 4 + c] * fx) * fy; return o; }
// opt: {w,h,guide,k (badness),bg image, sleeve, off (placement error), up, empty (no card at all), under (cards below it: [{card, dx, dy, rot}], in card widths), flat (the table's color), mode (0 table, 1 dim picture, 2 picture)}
function scene(card, bg, seed, o) {
  const r = A.rng(seed), k = o.k == null ? 1 : o.k, W = o.w, H = o.h, g = o.guide, gw = g[1][0] - g[0][0], gh = g[3][1] - g[0][1], cx = (g[0][0] + g[2][0]) / 2 + r.n() * 0.035 * k * gw, cy = (g[0][1] + g[2][1]) / 2 + r.n() * 0.035 * k * gw;
  const sc = 0.97 * Math.exp(r.n() * 0.05 * k), th = r.n() * 0.035 * k, tx = r.n() * 0.05 * k, ty = r.n() * 0.05 * k, c = Math.cos(th), s = Math.sin(th);
  const pt = (u, v) => { let x = u * gw * sc, y = v * gh * sc; const X = x * c - y * s, Y = x * s + y * c, p = 1 + tx * u + ty * v; return [cx + X / p, cy + Y / p]; };
  const q = [pt(-.5, -.5), pt(.5, -.5), pt(.5, .5), pt(-.5, .5)], I = inv(E.homography(q));
  const mode = r() * 4 | 0, flat = [20 + r() * 200, 20 + r() * 200, 20 + r() * 200], grain = r() * 14, sl = o.sleeve ? 0.028 + r() * 0.02 : 0, scol = r() < .5 ? [8, 8, 10] : [r() * 255, r() * 255, r() * 255], bz = 0.6 + r() * 2.2, bx = r() * 60, by = r() * 100;
  if (o.flat) o.flat.forEach((v, i) => { flat[i] = v; });
  const out = new Float32Array(W * H * 3), t = [0, 0, 0], ss = 2, on = (u, v) => { if (u < 0 || v < 0 || u > 1 || v > 1) return false; const ex = 1 - Math.min(u, 1 - u) / 0.047, ey = 1 - Math.min(v, 1 - v) / 0.047 / E.ASPECT; return !(ex > 0 && ey > 0 && ex * ex + ey * ey > 1); };
  const below = (u, v) => { for (const b of o.under || []) { const x = u - .5 - b.dx, y = (v - .5) / E.ASPECT - b.dy, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), U = x * c + y * s + .5, V = (y * c - x * s) * E.ASPECT + .5; if (on(U, V)) { samp(b.card, U * b.card.w - .5, V * b.card.h - .5, t); return true; } } return false; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let R = 0, G = 0, B = 0;
    for (let a = 0; a < ss; a++) for (let b = 0; b < ss; b++) {
      const X = x + (a + .5) / ss, Y = y + (b + .5) / ss, z = I[6] * X + I[7] * Y + I[8], u = (I[0] * X + I[1] * Y + I[2]) / z, v = (I[3] * X + I[4] * Y + I[5]) / z;
      const rx = 0.047, ry = rx * E.ASPECT; let inside = u >= 0 && v >= 0 && u <= 1 && v <= 1;
      if (inside) { const ex = Math.max(0, rx - Math.min(u, 1 - u)) / rx, ey = Math.max(0, ry - Math.min(v, 1 - v)) / ry; if (ex > 0 && ey > 0 && ex * ex + ey * ey > 1) inside = false; }
      if (o.empty) inside = false;
      if (inside) samp(card, u * card.w - .5, v * card.h - .5, t);
      else if (sl && !o.empty && u > -sl && u < 1 + sl && v > -sl * .72 && v < 1 + sl * .72) { t[0] = scol[0]; t[1] = scol[1]; t[2] = scol[2]; }
      else if (o.under && below(u, v)) ;
      else if (!bg || (o.mode == null ? mode : o.mode) === 0) { const e = (Math.sin(X * .09 + Math.sin(Y * .013) * 4) * .5 + Math.sin(X * .31 + Y * .02)) * grain; t[0] = flat[0] + e; t[1] = flat[1] + e; t[2] = flat[2] + e; }
      else { samp(bg, bx + X / W * bg.w * .9 / bz, by + Y / H * bg.h * .6 / bz, t); if ((o.mode == null ? mode : o.mode) === 1) { t[0] *= .45; t[1] *= .45; t[2] *= .45; } }
      R += t[0]; G += t[1]; B += t[2]; }
    const i = (y * W + x) * 3, n = ss * ss; out[i] = R / n; out[i + 1] = G / n; out[i + 2] = B / n; }
  const L = A.finish(A.light(out, W, H, r, k), W, H, r, k * (o.soft == null ? 1 : o.soft)), d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { d[i * 4] = L[i * 3]; d[i * 4 + 1] = L[i * 3 + 1]; d[i * 4 + 2] = L[i * 3 + 2]; d[i * 4 + 3] = 255; }
  return { img: { w: W, h: H, d }, quad: q };
}
module.exports = { scene };
