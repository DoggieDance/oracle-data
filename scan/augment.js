// What a phone camera does to a card, for teaching and testing: slightly wrong corners, lamp tint, shade, glare, foil sheen, blur, noise, a finger.
const E = require('./core.js');
function rng(seed) { let s = seed >>> 0 || 1; const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; u.n = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(6.283185 * u()); return u; }
// k = how bad (1 = an ordinary careless shot)
function jitterQuad(q, r, k) {
  const w = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), dx = r.n() * 0.012 * k * w, dy = r.n() * 0.012 * k * w, sc = 1 + r.n() * 0.014 * k;
  const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, th = r.n() * 0.012 * k, c = Math.cos(th), s = Math.sin(th);
  return q.map(p => { const x = (p[0] - cx) * sc, y = (p[1] - cy) * sc; return [cx + x * c - y * s + dx + r.n() * 0.009 * k * w, cy + x * s + y * c + dy + r.n() * 0.009 * k * w]; });
}
function light(rgb, W, H, r, k) {
  const n = W * H, gain = Math.exp(r.n() * 0.3 * k), gam = Math.exp(r.n() * 0.18 * k), cast = [Math.exp(r.n() * 0.13 * k), 1, Math.exp(r.n() * 0.17 * k)];
  const th = r() * 6.283, gx = Math.cos(th), gy = Math.sin(th), slope = r.n() * 0.35 * k, sat = Math.exp(r.n() * 0.22 * k), lift = r() * 26 * k;
  const glare = r() < 0.45 * k ? { x: r() * W, y: r() * H, a: W * (0.08 + r() * 0.3), b: W * (0.06 + r() * 0.2), t: r() * 3.14, p: 60 + r() * 190 } : null;
  const foil = r() < 0.3 * k ? { f: 0.02 + r() * 0.08, t: r() * 6.28, p: 12 + r() * 45, o: r() * 6 } : null;
  const o = new Float32Array(n * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, sh = gain * Math.exp(slope * (gx * (x / W - .5) + gy * (y / H - .5)));
    let R = 255 * Math.pow(rgb[i] / 255, gam) * sh * cast[0], G = 255 * Math.pow(rgb[i + 1] / 255, gam) * sh, B = 255 * Math.pow(rgb[i + 2] / 255, gam) * sh * cast[2];
    const Y = .3 * R + .59 * G + .11 * B; R = Y + (R - Y) * sat + lift; G = Y + (G - Y) * sat + lift; B = Y + (B - Y) * sat + lift;
    if (glare) { const u = (x - glare.x) * Math.cos(glare.t) + (y - glare.y) * Math.sin(glare.t), v = -(x - glare.x) * Math.sin(glare.t) + (y - glare.y) * Math.cos(glare.t), e = glare.p * Math.exp(-(u * u) / (2 * glare.a * glare.a) - (v * v) / (2 * glare.b * glare.b)); R += e; G += e; B += e; }
    if (foil) { const f = foil.f * (x * Math.cos(foil.t) + y * Math.sin(foil.t)) * 6.28 + foil.o; R += foil.p * Math.max(0, Math.sin(f)); G += foil.p * Math.max(0, Math.sin(f + 2.1)); B += foil.p * Math.max(0, Math.sin(f + 4.2)); }
    o[i] = R; o[i + 1] = G; o[i + 2] = B;
  }
  return o;
}
function finish(o, W, H, r, k) { // blur then noise then clip
  const rad = r() < 0.55 * k ? 1 + (r() < 0.3 * k ? 1 : 0) : 0, n = W * H;
  if (rad) for (let c = 0; c < 3; c++) { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = o[i * 3 + c]; const b = E.blur(p, W, H, rad); for (let i = 0; i < n; i++) o[i * 3 + c] = b[i]; }
  const ns = 2 + r() * 9 * k; for (let i = 0; i < o.length; i++) o[i] = Math.max(0, Math.min(255, o[i] + r.n() * ns));
  if (r() < 0.25 * k) { // a fingertip over an edge
    const side = r() * 4 | 0, cx = side === 0 ? 0 : side === 1 ? W : r() * W, cy = side === 2 ? 0 : side === 3 ? H : r() * H, R = W * (0.07 + r() * 0.09), sk = [150 + r() * 70, 100 + r() * 60, 80 + r() * 50];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - cx, y - cy) < R) { const i = (y * W + x) * 3; o[i] = sk[0]; o[i + 1] = sk[1]; o[i + 2] = sk[2]; }
  }
  return o;
}
function shot(img, r, k) { return finish(light(E.warp(img, jitterQuad(E.fullQuad(img), r, k), E.CW, E.CH), E.CW, E.CH, r, k), E.CW, E.CH, r, k); }
module.exports = { rng, jitterQuad, light, finish, shot };
