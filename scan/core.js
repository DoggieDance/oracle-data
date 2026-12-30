/* ORACLE card eye. Pure functions, no DOM: runs in the app's worker, in Node (the daily data job) and in the tests,
   so a picture is read the same way everywhere. Images are {w,h,d} with d = RGBA bytes. */
(function (root) {
'use strict';
var VERSION = 1;
var CW = 72, CH = 100;           // canonical card size the features are read from
var YW = 24, YH = 33;            // brightness grid
var KW = 10, KH = 14;            // colour grid
var DIM = YW * YH + 2 * KW * KH; // raw feature length

// ---- geometry: homography from the unit square to a quad [tl,tr,br,bl] of [x,y]
function homography(q) {
  var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
  var dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  var den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}
function mapPt(H, u, v) { var w = H[6] * u + H[7] * v + 1; return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w]; }
function subQuad(q, u0, v0, u1, v1) { var H = homography(q); return [mapPt(H, u0, v0), mapPt(H, u1, v0), mapPt(H, u1, v1), mapPt(H, u0, v1)]; }

// Straighten a quad into a w*h float RGB picture. Averages n*n samples per output pixel when shrinking.
function warp(img, q, w, h, most) {
  var H = homography(q), out = new Float32Array(w * h * 3), W = img.w, Hh = img.h, d = img.d;
  var side = Math.max(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / w, Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) / h);
  var n = side > 3.2 ? 4 : side > 2.2 ? 3 : side > 1.2 ? 2 : 1; if (most && n > most) n = most; var inv = 1 / (n * n);
  var N = w * n, M = h * n, XM = W - 1.001, YM = Hh - 1.001, W4 = W * 4, h0 = H[0] / N, h3 = H[3] / N, h6 = H[6] / N;
  for (var yy = 0; yy < M; yy++) {
    var v = (yy + 0.5) / M, X = H[1] * v + H[2] + h0 * 0.5, Y = H[4] * v + H[5] + h3 * 0.5, Z = H[7] * v + 1 + h6 * 0.5, row = ((yy / n) | 0) * w * 3;
    for (var x = 0, o = row; x < w; x++, o += 3) for (var sx = 0; sx < n; sx++) {
      var k = 1 / Z, px = X * k - 0.5, py = Y * k - 0.5; X += h0; Y += h3; Z += h6;
      if (px < 0) px = 0; else if (px > XM) px = XM;
      if (py < 0) py = 0; else if (py > YM) py = YM;
      var ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy, i = (iy * W + ix) * 4, j = i + W4, f = fx * fy, c = fx - f, e = fy - f, a = 1 - fx - e;
      out[o] += d[i] * a + d[i + 4] * c + d[j] * e + d[j + 4] * f;
      out[o + 1] += d[i + 1] * a + d[i + 5] * c + d[j + 1] * e + d[j + 5] * f;
      out[o + 2] += d[i + 2] * a + d[i + 6] * c + d[j + 2] * e + d[j + 6] * f;
    }
  }
  if (n > 1) for (x = 0; x < out.length; x++) out[x] *= inv;
  return out;
}
function fullQuad(img) { return [[0, 0], [img.w, 0], [img.w, img.h], [0, img.h]]; }

// box blur of a w*h plane, radius r, edge-clamped (running sums)
function blur(p, w, h, r) {
  var t = new Float32Array(p.length), o = new Float32Array(p.length), x, y, s, k = 1 / (2 * r + 1), i, e = w - 1 - r, sums = new Float64Array(w), a, b, c;
  for (y = 0, i = 0; y < h; y++, i += w) {
    s = p[i] * (r + 1); for (x = 1; x <= r; x++) s += p[i + (x < w ? x : w - 1)];
    for (x = 0; x < w; x++) { t[i + x] = s * k; s += p[i + (x < e ? x + r + 1 : w - 1)] - p[i + (x > r ? x - r : 0)]; }
  }
  for (x = 0; x < w; x++) sums[x] = t[x] * (r + 1); for (y = 1; y <= r; y++) for (x = 0, i = (y < h ? y : h - 1) * w; x < w; x++) sums[x] += t[i + x];
  for (y = 0, i = 0; y < h; y++, i += w) { a = Math.min(h - 1, y + r + 1) * w; b = Math.max(0, y - r) * w; for (x = 0; x < w; x++) { c = sums[x]; o[i + x] = c * k; sums[x] = c + t[a + x] - t[b + x]; } }
  return o;
}
var SHARES = {}; // which of n cells fall into each of N, and by how much
function shares(n, N) {
  var key = n + '>' + N, r = SHARES[key]; if (r) return r; var at = new Uint16Array(N + 1), pos = [], wt = [];
  for (var k = 0; k < N; k++) { var a = k * n / N, b = (k + 1) * n / N, all = 0, from = pos.length; at[k] = from; for (var i = a | 0; i < b && i < n; i++) { var w = Math.min(b, i + 1) - Math.max(a, i); if (w <= 1e-9) continue; pos.push(i); wt.push(w); all += w; } for (i = from; i < wt.length; i++) wt[i] /= all; }
  at[N] = pos.length; return SHARES[key] = { at: at, pos: Uint16Array.from(pos), wt: Float32Array.from(wt) };
}
function shrink(p, w, h, W, H) { // area average, across and then down
  var o = new Float32Array(W * H), t = new Float32Array(W * h), A = shares(w, W), B = shares(h, H), x, y, i, s, k, q;
  for (y = 0; y < h; y++) for (x = 0, q = y * w; x < W; x++) { s = 0; for (i = A.at[x], k = A.at[x + 1]; i < k; i++) s += p[q + A.pos[i]] * A.wt[i]; t[y * W + x] = s; }
  for (y = 0; y < H; y++) for (i = B.at[y], k = B.at[y + 1]; i < k; i++) { s = B.wt[i]; q = B.pos[i] * W; for (x = 0; x < W; x++) o[y * W + x] += t[q + x] * s; }
  return o;
}
// The raw feature of a straightened CW*CH picture. Brightness is made local (each spot against its surroundings), so
// shade, exposure and soft glare drop out; colour is taken relative to the card's own average, so lamp tint drops out.
var LOG = null; // ln(v + 14) for v = 0..255 in steps of 1/16
function feature(rgb) {
  var n = CW * CH, Y = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), i; if (!LOG) { LOG = new Float32Array(4097); for (i = 0; i < 4097; i++) LOG[i] = Math.log(i / 16 + 14); }
  var mr = 0, mg = 0, mb = 0;
  for (i = 0; i < n; i++) { mr += rgb[i * 3]; mg += rgb[i * 3 + 1]; mb += rgb[i * 3 + 2]; }
  mr = Math.log(mr / n + 8); mg = Math.log(mg / n + 8); mb = Math.log(mb / n + 8);
  for (i = 0; i < n; i++) {
    var r = LOG[(rgb[i * 3] * 16 + 0.5) | 0] - mr, g = LOG[(rgb[i * 3 + 1] * 16 + 0.5) | 0] - mg, b = LOG[(rgb[i * 3 + 2] * 16 + 0.5) | 0] - mb;
    Y[i] = 0.3 * r + 0.59 * g + 0.11 * b; A[i] = r - g; B[i] = b - g;
  }
  var m = blur(Y, CW, CH, 11), sq = new Float32Array(n);
  for (i = 0; i < n; i++) { Y[i] -= m[i]; sq[i] = Y[i] * Y[i]; }
  var v = blur(sq, CW, CH, 14);
  for (i = 0; i < n; i++) Y[i] /= Math.sqrt(Math.max(0, v[i])) + 0.12;
  var y = shrink(Y, CW, CH, YW, YH), a = shrink(A, CW, CH, KW, KH), c = shrink(B, CW, CH, KW, KH), f = new Float32Array(DIM), k = 0;
  for (i = 0; i < y.length; i++) f[k++] = y[i];
  var ma = 0, mc = 0; for (i = 0; i < a.length; i++) { ma += a[i]; mc += c[i]; } ma /= a.length; mc /= c.length;
  for (i = 0; i < a.length; i++) f[k++] = Math.max(-2, Math.min(2, a[i] - ma));
  for (i = 0; i < c.length; i++) f[k++] = Math.max(-2, Math.min(2, c[i] - mc));
  return f;
}
function flip180(rgb) { var n = rgb.length / 3, o = new Float32Array(rgb.length); for (var i = 0; i < n; i++) { var j = n - 1 - i; o[i * 3] = rgb[j * 3]; o[i * 3 + 1] = rgb[j * 3 + 1]; o[i * 3 + 2] = rgb[j * 3 + 2]; } return o; }

// ---- the two hot loops, in WebAssembly where the browser has it (source: scan/fast.wat); plain JavaScript otherwise
var FAST = 'AGFzbQEAAAABEAJgBH9/f38AYAV/f39/fwADAwIAAQUDAQABBxMDAW0CAARsZWFkAAAEcHJvagABCuUCArEBAgV7AX8gAf0ABAAhBCAB/QAEECEFIAH9AAQgIQYgAf0ABDAhByADIAJBAnRqIQkCQANAIAMgCU8NASAA/QEDACAE/boBIAD9AQMIIAX9ugH9rgEgAP0BAxAgBv26ASAA/QEDGCAH/boB/a4B/a4BIQggCCAIIAj9DQgJCgsMDQ4PAAECAwQFBgf9rgEhCCADIAj9GwAgCP0bAWo2AgAgAEEgaiEAIANBBGohAwwACwsLrwECAnsDfyAEIANBAnRqIQkgASACQQJ0aiEIAkADQCAEIAlPDQFDAAAAAP0TIQVDAAAAAP0TIQYgASEHA0AgBSAA/QAEACAH/QAEAP3mAf3kASEFIAYgAP0ABBAgB/0ABBD95gH95AEhBiAAQSBqIQAgB0EgaiEHIAcgCEkNAAsgBSAG/eQBIQUgBCAF/R8AIAX9HwGSIAX9HwIgBf0fA5KSOAIAIARBBGohBAwACwsL';
function fast(bytes) { // → {x: exports, take(n): address}
  if (typeof WebAssembly === 'undefined') return null;
  try { var t = atob(FAST), u = new Uint8Array(t.length); for (var i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); var x = new WebAssembly.Instance(new WebAssembly.Module(u)).exports; x.m.grow(Math.ceil(bytes / 65536) + 1); return x; } catch (e) { return null; }
}
// ---- model: {dims, mean:Float32[DIM], P:Float32[dims*DIM]} → unit vector
function project(model, f) {
  var D = model.dims, o, P = model.P, mean = model.mean, s = 0, k = 0, i, j, g, F = model.fast;
  if (F === undefined) { F = fast((D * DIM + DIM + D) * 4 + 64); model.fast = F = F ? { x: F, p: 16, f: 16 + D * DIM * 4, o: 16 + (D + 1) * DIM * 4 } : null; if (F) { new Float32Array(F.x.m.buffer, F.p, D * DIM).set(P); F.g = new Float32Array(F.x.m.buffer, F.f, DIM); F.r = new Float32Array(F.x.m.buffer, F.o, D); } }
  g = F ? F.g : new Float32Array(DIM); for (j = 0; j < DIM; j++) g[j] = f[j] - mean[j];
  if (F) { F.x.proj(F.p, F.f, DIM, D, F.o); o = new Float32Array(F.r); for (i = 0; i < D; i++) s += o[i] * o[i]; }
  else { o = new Float32Array(D); for (i = 0; i < D; i++) { var t = 0; for (j = 0; j < DIM; j++) t += P[k++] * g[j]; o[i] = t; s += t * t; } }
  s = 1 / (Math.sqrt(s) || 1); for (i = 0; i < D; i++) o[i] *= s;
  return o;
}
// ---- search: vecs = Int8Array(count*dims), each a unit vector scaled so |v| = 127*k; returns best matches
// Two passes: the leading numbers of each fingerprint carry most of the difference, so every look is scored on those and
// only the best few hundred are compared in full.
var LEAD = 32;
function search(index, q, top) {
  var D = index.dims, N = index.count, K = top || 5, V = index.vecs, i, j, p, s;
  if (!index.lead) { var L = index.lead = new Int8Array(N * LEAD); for (i = 0; i < N; i++) for (j = 0; j < LEAD; j++) L[i * LEAD + j] = V[i * D + j]; index.part = new Int32Array(N);
    var F = fast(N * (LEAD + 4) + 256); if (F) { var at = 128 + N * LEAD, m = F.m.buffer; at += 16 - at % 16; new Int8Array(m, 128, N * LEAD).set(L); index.fast = { x: F, q: new Int16Array(m, 16, LEAD), at: at }; index.part = new Int32Array(m, at, N); index.lead = true; } }
  var A = index.lead, part = index.part, qi = new Int32Array(D), hist = new Int32Array(1024), lo = 1e9, hi = -1e9;
  for (j = 0; j < D; j++) qi[j] = Math.round(q[j] * 8192);
  if (index.fast) { for (j = 0; j < LEAD; j++) index.fast.q[j] = qi[j]; index.fast.x.lead(128, 16, N, index.fast.at); for (i = 0; i < N; i++) { s = part[i]; if (s < lo) lo = s; if (s > hi) hi = s; } }
  else
  for (i = 0, p = 0; i < N; i++) { s = 0; for (j = 0; j < LEAD; j += 4, p += 4) s += A[p] * qi[j] + A[p + 1] * qi[j + 1] + A[p + 2] * qi[j + 2] + A[p + 3] * qi[j + 3]; part[i] = s; if (s < lo) lo = s; if (s > hi) hi = s; }
  var k = 1023 / (hi - lo || 1), want = 400, n = 0, cut = 0;
  for (i = 0; i < N; i++) hist[(part[i] - lo) * k | 0]++;
  for (i = 1023; i >= 0; i--) { n += hist[i]; if (n >= want) { cut = lo + i / k; break; } }
  var bs = new Float64Array(K).fill(-1e12), bi = new Int32Array(K).fill(-1);
  for (i = 0; i < N; i++) if (part[i] >= cut) {
    s = part[i]; for (j = LEAD, p = i * D + LEAD; j < D; j++, p++) s += V[p] * qi[j];
    if (s > bs[K - 1]) { var z = K - 1; while (z > 0 && bs[z - 1] < s) { bs[z] = bs[z - 1]; bi[z] = bi[z - 1]; z--; } bs[z] = s; bi[z] = i; }
  }
  var out = []; for (i = 0; i < K; i++) if (bi[i] >= 0) out.push({ i: bi[i], s: bs[i] / 8192 / index.scale });
  return out;
}

// ---- finding the card. Around where the guide says a card should be, look for its four straight edges.
// frame should be small (card ~150px wide). Returns candidate quads, best first; the matcher decides between them.
function edgeMaps(img) {
  var w = img.w, h = img.h, d = img.d, gx = new Float32Array(w * h), gy = new Float32Array(w * h), W4 = w * 4;
  for (var y = 1; y < h - 1; y++) for (var x = 1, o = y * w + 1, i = o * 4; x < w - 1; x++, o++, i += 4) {
    var mx = 0, my = 0, n = i - W4, s = i + W4;
    for (var c = 0; c < 3; c++) { // the strongest of the three colours
      var nw = d[n - 4 + c], ne = d[n + 4 + c], sw = d[s - 4 + c], se = d[s + 4 + c], p = se - nw, q = ne - sw, a = (d[i + 4 + c] - d[i - 4 + c]) * 2 + p + q, b = (d[s + c] - d[n + c]) * 2 + p - q;
      if (a < 0) a = -a; if (b < 0) b = -b; if (a > mx) mx = a; if (b > my) my = b;
    }
    // an edge pointing the wrong way is no evidence; strong ones saturate so one bright spot cannot carry a line
    if (mx * 0.6 < my) { var vy = my - mx * 0.6; gy[o] = vy / (vy + 90); } if (my * 0.6 < mx) { var vx = mx - my * 0.6; gx[o] = vx / (vx + 90); }
  }
  return { w: w, h: h, gx: gx, gy: gy };
}
function sideLines(M, p0, p1, vertical, band, tilt, keep) {
  // candidates: line through (p0 + a) and (p1 + b), moving across the side
  var G = vertical ? M.gx : M.gy, w = M.w, h = M.h, S = 36, step = Math.max(1, band / 22), out = [], n = Math.floor(band / step);
  var L = vertical ? p1[1] - p0[1] : p1[0] - p0[0];
  for (var ia = -n; ia <= n; ia++) for (var ib = -n; ib <= n; ib++) {
    var a = ia * step, b = ib * step; if (Math.abs(a - b) > tilt * L) continue;
    var s = 0, hit = 0;
    for (var k = 0; k < S; k++) {
      var t = 0.07 + 0.86 * (k + 0.5) / S, off = a + (b - a) * t;
      var x = p0[0] + (p1[0] - p0[0]) * t + (vertical ? off : 0), y = p0[1] + (p1[1] - p0[1]) * t + (vertical ? 0 : off), xi = x | 0, yi = y | 0;
      if (xi < 0 || yi < 0 || xi >= w - 1 || yi >= h - 1) continue;
      var q = yi * w + xi, v; if (vertical) { var f = x - xi; v = G[q] * (1 - f) + G[q + 1] * f; } else { var g = y - yi; v = G[q] * (1 - g) + G[q + w] * g; }
      s += v; if (v > 0.15) hit++;
    }
    out.push([s / S * (0.4 + 0.6 * hit / S), a, b]);
  }
  out.sort(function (m, n) { return n[0] - m[0]; });
  var res = [];
  for (var i = 0; i < out.length && res.length < keep; i++) {
    var o = out[i], ok = true;
    for (var j = 0; j < res.length; j++) if (Math.abs(o[1] - res[j][1]) + Math.abs(o[2] - res[j][2]) < 5 * step) { ok = false; break; }
    if (ok) res.push(o);
  }
  return res.map(function (o) { return { s: o[0], a: vertical ? [p0[0] + o[1], p0[1]] : [p0[0], p0[1] + o[1]], b: vertical ? [p1[0] + o[2], p1[1]] : [p1[0], p1[1] + o[2]] }; });
}
function cross(l, m) {
  var x1 = l.a[0], y1 = l.a[1], x2 = l.b[0], y2 = l.b[1], x3 = m.a[0], y3 = m.a[1], x4 = m.b[0], y4 = m.b[1], D = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(D) < 1e-6) return null; var p = x1 * y2 - y1 * x2, q = x3 * y4 - y3 * x4;
  return [(p * (x3 - x4) - (x1 - x2) * q) / D, (p * (y3 - y4) - (y1 - y2) * q) / D];
}
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
var ASPECT = 63 / 88;
function locate(img, guide, opt) {
  opt = opt || {}; var M = opt.maps || edgeMaps(img), g = guide, w = dist(g[0], g[1]), h = dist(g[0], g[3]), keep = opt.keep || 5;
  var bx = w * (opt.band || 0.2), by = h * (opt.band || 0.2) * 0.8, tl = opt.tilt || 0.16;
  var Ls = sideLines(M, g[0], g[3], true, bx, tl, keep), Rs = sideLines(M, g[1], g[2], true, bx, tl, keep), Ts = sideLines(M, g[0], g[1], false, by, tl, keep), Bs = sideLines(M, g[3], g[2], false, by, tl, keep), out = [];
  Ls.forEach(function (l) { Rs.forEach(function (r) { Ts.forEach(function (t) { Bs.forEach(function (b) {
    var q = [cross(l, t), cross(r, t), cross(r, b), cross(l, b)]; if (!q[0] || !q[1] || !q[2] || !q[3]) return;
    var w1 = dist(q[0], q[1]), w2 = dist(q[3], q[2]), h1 = dist(q[0], q[3]), h2 = dist(q[1], q[2]), ar = (w1 + w2) / (h1 + h2);
    var dev = Math.abs(Math.log(ar / ASPECT)); if (dev > 0.14) return;
    var sk = Math.abs(Math.log(w1 / w2)) + Math.abs(Math.log(h1 / h2)); if (sk > 0.3) return;
    // corners must be near square
    var c = ((q[1][0] - q[0][0]) * (q[3][0] - q[0][0]) + (q[1][1] - q[0][1]) * (q[3][1] - q[0][1])) / (w1 * h1); if (Math.abs(c) > 0.2) return;
    out.push({ q: q, s: (l.s + r.s + t.s + b.s) / 4 + 0.25 * Math.min(l.s, r.s, t.s, b.s) - dev * 1.2 - sk * 0.25 - Math.abs(c) * 0.3 + 0.06 * (w1 + w2) / (2 * w) });
  }); }); }); });
  out.sort(function (a, b) { return b.s - a.s; });
  return out.slice(0, opt.max || (opt.more ? 300 : 60));
}
function grow(q, x, y) { return subQuad(q, -x, -y, 1 + x, 1 + y); }

// The frame printed on a card draws a stronger outline than its black edge. If that is what was found, the edge lies a little
// outside it: the same all around on old cards, twice as far at the bottom on new ones.
function around(q, flip) { return [subQuad(q, -0.053, -0.037, 1.053, 1.037), subQuad(q, -0.051, flip ? -0.098 : -0.039, 1.051, flip ? 1.039 : 1.098), grow(q, 0.11, 0.08), grow(q, -0.05, -0.036)]; }

// ---- reading one frame: try the likeliest quads, let the match decide, then nudge the corners to fit the found card
// opt.more: so many quads more if none was a sure match. On a pile, black edge on black edge, the likeliest are those of the whole pile
function read(img, guide, model, index, opt) {
  opt = opt || {}; var cands = locate(img, guide, opt), quads = cands.map(function (c) { return c.q; }), best = null, tried = 0;
  function look(q, flip) {
    var rgb = warp(img, q, CW, CH); if (flip) rgb = flip180(rgb);
    var v = project(model, feature(rgb)), m = search(index, v, 4); tried++;
    var r = { quad: q, flip: !!flip, v: v, m: m, s: m[0].s };
    if (!best || r.s > best.s) best = r; return r;
  }
  var i, seen = [], n = 0, most = opt.tries || 10, w = dist(guide[0], guide[1]);
  function fresh(q) { for (var a = 0; a < seen.length; a++) { var m = 0; for (var b = 0; b < 4; b++) m = Math.max(m, dist(q[b], seen[a][b])); if (m < 0.035 * w) return false; } seen.push(q); return true; }
  for (i = 0; i < quads.length && n < most && !(best && best.s > 0.78); i++) if (fresh(quads[i])) { look(quads[i]); n++; }
  if (!best || best.s < 0.7) { look(guide); if (quads[0]) { look(grow(quads[0], 0.05, 0.036)); look(grow(quads[0], -0.03, -0.022)); } }
  if (best.s < 0.62 && opt.flip !== false) { for (var z = 0; z < Math.min(3, quads.length); z++) look(quads[z], true); if (!quads.length) look(guide, true); }
  if (best.s < 0.9 && best.s > 0.5) { var f0 = best.flip; around(best.quad, f0).forEach(function (q) { look(q, f0); }); }
  if (best.s > (opt.floor || 0.42) && opt.refine !== 0) refine(img, model, index, best, opt.refine || 2);
  if (opt.more && best.s > 0.5 && best.s < 0.86 && cands[0] && cands[0].s > 0.4) {
    var was = best; best = null; n = 0; for (; i < quads.length && n < opt.more; i++) if (fresh(quads[i])) { look(quads[i], was.flip); n++; }
    if (best && best.s > was.s - 0.12) refine(img, model, index, best, opt.refine || 2); if (!best || best.s < was.s) best = was;
  }
  if (opt.refine !== 0) { best.m = search(index, best.v, 10); best.s = best.m[0].s; }
  best.tried = tried; best.edge = cands[0] ? cands[0].s : 0;
  return best;
}
// Every printing the photo could be: the best look, plus close seconds of the same card (the same art in an older frame)
function family(db, m, room) {
  var nm = db.name(m[0].i), out = [], seen = {}; m.forEach(function (x) { if (x.s < m[0].s - (room || 0.14) || db.name(x.i) !== nm) return; db.prints(x.i).forEach(function (p) { if (!seen[p.id]) { seen[p.id] = 1; out.push(p); } }); }); return out;
}
// The other pictures this card has been printed with, likeliest first: for when the one that was found does not line up after all.
function kin(db, m, v, has) {
  if (!db.byName) { db.byName = {}; for (var i = 0; i < db.index.count; i++) { var k = db.nameNo(i); (db.byName[k] = db.byName[k] || []).push(i); } }
  var skip = {}, out = []; has.forEach(function (p) { skip[p.id] = 1; });
  db.byName[db.nameNo(m[0].i)].map(function (i) { return { i: i, s: dotRow(db.index, i, v) }; }).sort(function (a, b) { return b.s - a.s; }).forEach(function (x) { db.prints(x.i).forEach(function (p) { if (!skip[p.id] && out.length < 40) { skip[p.id] = 1; p.s = x.s; out.push(p); } }); });
  return out;
}
function dotRow(index, i, v) { var D = index.dims, p = i * D, s = 0; for (var j = 0; j < D; j++) s += index.vecs[p + j] * v[j]; return s / index.scale; }
function refine(img, model, index, best, rounds) {
  // while the corners are off the first guess may be the wrong card: keep a couple dozen in the race
  var ids = search(index, best.v, best.s > 0.86 ? 4 : 24).map(function (x) { return x.i; }), w = dist(best.quad[0], best.quad[1]), st = 0.016 * w;
  // whole-card moves first (shift, scale), then single corners
  var moves = [[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1]];
  function tryQ(q) { var rgb = warp(img, q, CW, CH); if (best.flip) rgb = flip180(rgb); var v = project(model, feature(rgb)), s = -1; for (var z = 0; z < ids.length; z++) s = Math.max(s, dotRow(index, ids[z], v)); if (s > best.s + 0.002) { best.s = s; best.v = v; best.quad = q; return true; } return false; }
  for (var r = 0; r < rounds; r++) {
    moves.forEach(function (m) {
      for (var k = 0; k < 3; k++) { var q0 = best.quad, cx = (q0[0][0] + q0[2][0]) / 2, cy = (q0[0][1] + q0[2][1]) / 2;
        var q = q0.map(function (p) { return [p[0] + m[0] * st + m[2] * st * (p[0] - cx) / (w / 2), p[1] + m[1] * st + m[3] * st * (p[1] - cy) / (w / 2)]; }); if (!tryQ(q)) break; } });
    for (var c = 0; c < 4; c++) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (m) { var q = best.quad.map(function (p) { return p.slice(); }); q[c][0] += m[0] * st * 1.4; q[c][1] += m[1] * st * 1.4; tryQ(q); });
    st *= 0.5; if (r + 1 < rounds && best.s < 0.86) ids = search(index, best.v, 24).map(function (x) { return x.i; });
  }
}

// ---- which printing? Same art, same frame, different set: only a few spots on the card differ (set symbol, collector
// line, date, a list mark). Find the spots where the candidates differ from each other, and ask the photo only there.
var TW = 372, TH = 520, TB = 16; // comparison size, block size
function grayOf(rgb, n) { var o = new Float32Array(n); for (var i = 0; i < n; i++) o[i] = 0.3 * rgb[i * 3] + 0.59 * rgb[i * 3 + 1] + 0.11 * rgb[i * 3 + 2]; return o; }
function crisp(rgb) { var g = grayOf(rgb, TW * TH), s = blur(g, TW, TH, 1), m = blur(g, TW, TH, 9), o = new Float32Array(g.length); for (var i = 0; i < o.length; i++) o[i] = s[i] - m[i]; return o; }
function sheet(img, quad, flip) { var r = warp(img, quad || fullQuad(img), TW, TH); return crisp(flip ? flip180(r) : r); }
function ncc(A, B, x, y, w, h, dx, dy) { // B sampled at +dx,dy
  var sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, n = w * h;
  for (var j = 0; j < h; j++) { var p = (y + j) * TW + x, q = (y + j + dy) * TW + x + dx; for (var i = 0; i < w; i++) { var a = A[p + i], b = B[q + i]; sa += a; sb += b; aa += a * a; bb += b * b; ab += a * b; } }
  var va = aa - sa * sa / n, vb = bb - sb * sb / n; return (ab - sa * sb / n) / Math.sqrt((va + n * 6) * (vb + n * 6));
}
function bestNcc(A, B, x, y, w, h, R, at) { // coarse then fine shift search
  var b = -2, bx = 0, by = 0, dx, dy;
  function t(dx, dy) { if (x + dx < 0 || y + dy < 0 || x + dx + w > TW || y + dy + h > TH) return; var v = ncc(A, B, x, y, w, h, dx, dy); if (v > b) { b = v; bx = dx; by = dy; } }
  var cx = at ? at[0] : 0, cy = at ? at[1] : 0;
  for (dy = -R; dy <= R; dy += 2) for (dx = -R; dx <= R; dx += 2) t(cx + dx, cy + dy);
  cx = bx; cy = by; for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) if (dx || dy) t(cx + dx, cy + dy);
  return [b, bx, by];
}
// how alike are two patches when both ink and its absence count: 1 = same, 0 = one has something the other lacks.
// k = how much fainter B is printed than A (a photo is flatter than a scan)
function same(A, B, x, y, n, R, k, floor) {
  var N = n * n, sa = 0, aa = 0, i, j, best = -9; for (j = 0; j < n; j++) for (i = 0; i < n; i++) { var a = A[(y + j) * TW + x + i]; sa += a; aa += a * a; } aa -= sa * sa / N;
  for (var dy = -R; dy <= R; dy++) for (var dx = -R; dx <= R; dx++) {
    if (x + dx < 0 || y + dy < 0 || x + dx + n > TW || y + dy + n > TH) continue; var sb = 0, bb = 0, ab = 0;
    for (j = 0; j < n; j++) { var p = (y + j) * TW + x, q = (y + j + dy) * TW + x + dx; for (i = 0; i < n; i++) { var v = B[q + i]; sb += v; bb += v * v; ab += A[p + i] * v; } }
    bb = (bb - sb * sb / N) * k * k; ab = (ab - sa * sb / N) * k; var c = 1 - (aa + bb - 2 * ab) / (aa + bb + N * floor); if (c > best) best = c;
  }
  return [best, aa / N];
}
function spread(A, x, y, n) { var x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(TW, x + n), y1 = Math.min(TH, y + n), s = 0, q = 0, m = 0; for (var j = y0; j < y1; j += 2) for (var i = x0; i < x1; i += 2) { var v = A[j * TW + i]; s += v; q += v * v; m++; } return Math.sqrt(Math.max(0, q / m - s * s / m / m)); }
// photo: the camera's card laid over refs[0]; refs: sheets of the candidates, lined up with each other.
// Returns {scores, best, sure (lead over the next), weight (how much there was to go on)}
function tell(photo, refs, own) { // own: the photo laid over each candidate separately
  var n = refs.length, blocks = [], x, y, i;
  for (y = 6; y + TB <= TH - 6; y += TB / 2) for (x = 8; x + TB <= TW - 8; x += TB / 2) {
    var d = 0, v0 = 0; for (i = 1; i < n && i < 16; i++) { var r = same(refs[0], refs[i], x, y, TB, 1, 1, 30), vi = spread(refs[i], x, y, TB); v0 = Math.max(r[1], vi * vi); d = Math.max(d, (1 - r[0]) * v0); }
    if (d > 45) blocks.push([d, x, y]);
  }
  blocks.sort(function (a, b) { return b[0] - a[0]; }); var top = blocks.length ? blocks[0][0] : 0; blocks = blocks.filter(function (b, i) { return i < 60 && b[0] > top * 0.12; });
  var sc = new Float64Array(n), wt = 0;
  blocks.forEach(function (b) {
    // each against its own contrast: a soft scan must not beat a crisp one just because the photo is soft too
    var r = refs.map(function (ref, i) { var o = own ? own[i] : photo, k = spread(ref, b[1] - 36, b[2] - 36, TB + 72) / (spread(o, b[1] - 36, b[2] - 36, TB + 72) + 1); return same(ref, o, b[1], b[2], TB, 3, Math.max(0.5, Math.min(3, k)), 60)[0]; }), hi = Math.max.apply(null, r), w = Math.sqrt(b[0]) / 20 * Math.max(0.05, hi); wt += w; for (i = 0; i < n; i++) sc[i] += w * r[i];
  });
  var out = Array.from(sc).map(function (v) { return wt ? v / wt : 0; }), s = out.slice().sort(function (a, b) { return b - a; });
  return { scores: out, best: out.indexOf(s[0]), sure: n < 2 ? 1 : s[0] - s[1], blocks: blocks.length, weight: wt };
}

// ---- the data file: "OEYE" | u32 header bytes | JSON header {v,dims,dim,count,scale,date,prints,names} | mean f32 | P f32 |
// vecs i8 (dims a multiple of 4) | name number of each look u32 | first printing of each look u32 (count+1) |
// printings, 17 bytes each: Scryfall id + face (bit 0), clear scan (bit 1), filed without having seen its picture (bit 2) | card names, one per line
function load(ab) {
  var u8 = new Uint8Array(ab), dv = new DataView(ab); if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'OEYE') throw new Error('not a scan file');
  var hl = dv.getUint32(4, true), td = new TextDecoder(), meta = JSON.parse(td.decode(new Uint8Array(ab, 8, hl))), o = 8 + hl, D = meta.dims, N = meta.count;
  if (meta.v !== VERSION || meta.dim !== DIM) throw new Error('scan file is version ' + meta.v);
  var mean = new Float32Array(ab, o, DIM); o += DIM * 4; var P = new Float32Array(ab, o, DIM * D); o += P.byteLength; var vecs = new Int8Array(ab, o, N * D); o += N * D;
  var nameOf = new Uint32Array(ab, o, N); o += N * 4; var first = new Uint32Array(ab, o, N + 1); o += (N + 1) * 4; var pr = new Uint8Array(ab, o, meta.prints * 17); o += pr.length;
  var names = td.decode(new Uint8Array(ab, o)).split('\n'), hex = []; for (var i = 0; i < 256; i++) hex.push((i < 16 ? '0' : '') + i.toString(16));
  function print(k) { var a = k * 17, s = ''; for (var j = 0; j < 16; j++) { s += hex[pr[a + j]]; if (j === 3 || j === 5 || j === 7 || j === 9) s += '-'; } return { id: s, face: pr[a + 16] & 1, hi: pr[a + 16] & 2, guess: pr[a + 16] & 4 }; }
  return { meta: meta, model: { dims: D, mean: mean, P: P }, index: { dims: D, count: N, vecs: vecs, scale: meta.scale }, name: function (i) { return names[nameOf[i]]; }, nameNo: function (i) { return nameOf[i]; }, prints: function (i) { var r = []; for (var k = first[i]; k < first[i + 1]; k++) r.push(print(k)); return r; } };
}
// is the light any good? y = brightness of the card 0..255, glare = share of it washed out
function light(img, q) {
  var r = warp(img, q, 30, 42), n = 1260, y = 0, g = 0; for (var i = 0; i < n; i++) { var v = 0.3 * r[i * 3] + 0.59 * r[i * 3 + 1] + 0.11 * r[i * 3 + 2]; y += v; if (Math.min(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]) > 246) g++; }
  return { y: y / n, glare: g / n };
}

// Lay the photo exactly over a reference picture of the same card: see how far each patch has drifted, and move the four
// corners to undo it. Returns {quad, fit} with fit = share of patches that landed (0..1).
function half(p, W, H) { var w = W >> 1, h = H >> 1, o = new Float32Array(w * h); for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var i = 2 * y * W + 2 * x; o[y * w + x] = (p[i] + p[i + 1] + p[i + W] + p[i + W + 1]) / 4; } return o; }
function drift(A, B, W, H, x, y, n, R, st) { // best shift of patch A(x,y,n) inside B, within R
  var b = -2, bx = 0, by = 0, sa = 0, aa = 0, N = n * n, i, j; for (j = 0; j < n; j++) for (i = 0; i < n; i++) { var a = A[(y + j) * W + x + i]; sa += a; aa += a * a; } var va = aa - sa * sa / N; if (va < N * 25) return null;
  function at(dx, dy) { if (x + dx < 0 || y + dy < 0 || x + dx + n > W || y + dy + n > H) return; var sb = 0, bb = 0, ab = 0; for (j = 0; j < n; j++) { var p = (y + j) * W + x, q = (y + j + dy) * W + x + dx; for (i = 0; i < n; i++) { var v = B[q + i]; sb += v; bb += v * v; ab += A[p + i] * v; } } var c = (ab - sa * sb / N) / Math.sqrt(va * (bb - sb * sb / N + N * 6)); if (c > b) { b = c; bx = dx; by = dy; } }
  for (var dy = -R; dy <= R; dy += st) for (var dx = -R; dx <= R; dx += st) at(dx, dy);
  if (st > 1) { var cx = bx, cy = by; for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) if (dx || dy) at(cx + dx, cy + dy); }
  return [b, bx, by];
}
function solve(M, n) { for (var c = 0; c < n; c++) { var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; var t = M[c]; M[c] = M[p]; M[p] = t; if (Math.abs(M[c][c]) < 1e-9) return null; for (r = 0; r < n; r++) if (r !== c) { var f = M[r][c] / M[c][c]; for (var k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map(function (r, i) { return r[n] / r[i]; }); }
function fitShift(pts) { // du, dv as a gentle bilinear field a + bu + cv + duv; drop the strays twice
  var use = pts, co = null; for (var it = 0; it < 4; it++) { if (use.length < 6) return null; co = [1, 2].map(function (w) { var M = [0, 1, 2, 3].map(function () { return [0, 0, 0, 0, 0]; }); use.forEach(function (p) { var b = [1, p[3], p[4], p[3] * p[4]]; for (var i = 0; i < 4; i++) { for (var j = 0; j < 4; j++) M[i][j] += p[0] * b[i] * b[j]; M[i][4] += p[0] * b[i] * p[w]; } }); M[3][3] += 0.02 * use.length; M[1][1] += 1e-4; M[2][2] += 1e-4; return solve(M, 4); }); if (!co[0] || !co[1]) return null;
    var res = pts.map(function (p) { return Math.hypot(f(0, p[3], p[4]) - p[1], f(1, p[3], p[4]) - p[2]); }), s = res.slice().sort(function (a, b) { return a - b; }), lim = Math.max(1.6, s[s.length >> 1] * 2.2); use = pts.filter(function (p, i) { return res[i] <= lim; }); }
  function f(k, u, v) { var c = co[k]; return c[0] + c[1] * u + c[2] * v + c[3] * u * v; } return { f: f, n: use.length };
}
function align(img, quad, flip, ref) {
  var q = quad, best = { quad: quad, fit: 0, photo: null }, w = TW >> 1, h = TH >> 1, R2 = half(ref, TW, TH);
  for (var it = 0; it < 4; it++) {
    var ph = sheet(img, q, flip), fine = it > 1, A = fine ? ref : R2, B = fine ? ph : half(ph, TW, TH), W = fine ? TW : w, H = fine ? TH : h, n = fine ? 30 : 24, pts = [], tried = 0;
    for (var j = 0; j < 7; j++) for (var i = 0; i < 5; i++) { var x = Math.round(W * 0.05 + (W * 0.9 - n) * i / 4), y = Math.round(H * 0.04 + (H * 0.92 - n) * j / 6), d = drift(A, B, W, H, x, y, n, fine ? 6 : it ? 8 : 16, 2); if (!d) continue; tried++; if (d[0] > 0.45) pts.push([d[0] * d[0], d[1] / W, d[2] / H, (x + n / 2) / W, (y + n / 2) / H]); }
    pts.forEach(function (p) { p[1] *= 100; p[2] *= 140; }); var fs = fitShift(pts); if (!fs) break; var fit = fs.n / Math.max(12, tried);
    if (fit >= best.fit - 0.05) best = { quad: q, fit: fit, photo: ph };
    var Hm = homography(q), cs = [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (c) { return [c[0] + fs.f(0, c[0], c[1]) / 100, c[1] + fs.f(1, c[0], c[1]) / 140]; }); if (flip) cs = [cs[2], cs[3], cs[0], cs[1]].map(function (c) { return [1 - c[0], 1 - c[1]]; });
    q = cs.map(function (c) { return mapPt(Hm, c[0], c[1]); });
  }
  var last = sheet(img, q, flip); return { quad: q, fit: best.fit, photo: last };
}

// Scans of two printings are never cropped quite alike: slide sheet b onto sheet a.
function ontoSheet(a, b, near) { // near: already close, one fine pass will do
  var cur = b, H2 = half(a, TW, TH), acc = null;
  for (var it = near ? 2 : 0; it < 3; it++) {
    var fine = it > 0, A = fine ? a : H2, B = fine ? cur : half(cur, TW, TH), W = fine ? TW : TW >> 1, H = fine ? TH : TH >> 1, n = fine ? 30 : 24, pts = [];
    for (var j = 0; j < 8; j++) for (var i = 0; i < 6; i++) { var x = Math.round(W * 0.03 + (W * 0.94 - n) * i / 5), y = Math.round(H * 0.03 + (H * 0.94 - n) * j / 7), d = drift(A, B, W, H, x, y, n, near ? 8 : fine ? 4 : 10, 2); if (d && d[0] > 0.5) pts.push([d[0] * d[0], d[1] / W * 100, d[2] / H * 140, (x + n / 2) / W, (y + n / 2) / H]); }
    var fs = fitShift(pts); if (!fs || fs.n < 8) break;
    var fl = [0, 1].map(function (k) { return [[0, 0], [1, 0], [0, 1], [1, 1]].map(function (c) { return fs.f(k, c[0], c[1]); }); }); acc = acc ? acc.map(function (r, k) { return r.map(function (v, i) { return v + fl[k][i]; }); }) : fl;
    // always from the original, so it is only resampled once
    var o = new Float32Array(TW * TH); for (y = 0; y < TH; y++) { var v = (y + 0.5) / TH; for (x = 0; x < TW; x++) { var u = (x + 0.5) / TW, e = acc[0], g = acc[1], a0 = (1 - u) * (1 - v), a1 = u * (1 - v), a2 = (1 - u) * v, a3 = u * v,
      px = x + (e[0] * a0 + e[1] * a1 + e[2] * a2 + e[3] * a3) * TW / 100, py = y + (g[0] * a0 + g[1] * a1 + g[2] * a2 + g[3] * a3) * TH / 140; if (px < 0) px = 0; if (py < 0) py = 0; if (px > TW - 1.01) px = TW - 1.01; if (py > TH - 1.01) py = TH - 1.01; var ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy, p = iy * TW + ix; o[y * TW + x] = (b[p] * (1 - fx) + b[p + 1] * fx) * (1 - fy) + (b[p + TW] * (1 - fx) + b[p + TW + 1] * fx) * fy; } }
    cur = o;
  }
  return cur;
}
// the whole question in one call. sure = the photo itself settles it
function which(img, quad, flip, refs) { // refs[0] as is, the rest already ontoSheet(refs[0], …)
  // Big differences (another frame, another language) drown out small ones (a set symbol). So settle the big ones first,
  // drop who has clearly lost, and compare the rest again only where they differ from each other.
  var a = align(img, quad, flip, refs[0]), own = refs.map(function (ref) { return refs.length > 1 ? ontoSheet(ref, a.photo, true) : a.photo; }), live = refs.map(function (_, i) { return i; }), out = new Array(refs.length), t, base = 0;
  for (var round = 0; round < 4; round++) {
    t = tell(a.photo, live.map(function (i) { return refs[i]; }), live.map(function (i) { return own[i]; })); var hi = t.scores[t.best]; if (!round) base = hi;
    live.forEach(function (i, k) { out[i] = t.scores[k] - round * 2; }); if (t.weight <= 7) break;
    var stay = live.filter(function (_, k) { return hi - t.scores[k] < 0.18; }); if (stay.length === live.length || stay.length < 2) break; live = stay;
  }
  for (var i = 0; i < out.length; i++) out[i] += live.indexOf(i) >= 0 ? round * 2 : 0; var top = Math.max.apply(null, live.map(function (i) { return out[i]; }));
  for (i = 0; i < out.length; i++) if (live.indexOf(i) < 0) out[i] = Math.min(top - 0.2, Math.max(-1, out[i]));
  t.scores = out; t.best = out.indexOf(top); t.fit = a.fit; t.quad = a.quad; t.base = base; t.lead = t.sure;
  t.sure = refs.length < 2 || (a.fit > 0.45 && t.weight > 7 && t.lead > 0.035 && base > 0.6 && top > (t.lead > 0.1 ? 0.6 : 0.8)); return t;
}

// ---- tools for reading whole photos
function centre(q) { return [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4]; }
function wide(q) { return (dist(q[0], q[1]) + dist(q[3], q[2])) / 2; }
function halved(img) { // half the size, each pixel the average of four
  var W = img.w, w = W >> 1, h = img.h >> 1, d = img.d, o = new Uint8ClampedArray(w * h * 4), W4 = W * 4;
  for (var y = 0, q = 0; y < h; y++) for (var x = 0, p = y * 2 * W4; x < w; x++, p += 8, q += 4) { o[q] = (d[p] + d[p + 4] + d[p + W4] + d[p + W4 + 4] + 2) >> 2; o[q + 1] = (d[p + 1] + d[p + 5] + d[p + W4 + 1] + d[p + W4 + 5] + 2) >> 2; o[q + 2] = (d[p + 2] + d[p + 6] + d[p + W4 + 2] + d[p + W4 + 6] + 2) >> 2; o[q + 3] = 255; }
  return { w: w, h: h, d: o };
}
function halves(img) { var l = [img]; while (Math.max(l[l.length - 1].w, l[l.length - 1].h) > 260) l.push(halved(l[l.length - 1])); return l; }
function through(G, p) { var z = G[6] * p[0] + G[7] * p[1] + G[8]; return [(G[0] * p[0] + G[1] * p[1] + G[2]) / z, (G[3] * p[0] + G[4] * p[1] + G[5]) / z]; }
function inverse(m) { var A = m[4] * m[8] - m[5] * m[7], B = m[5] * m[6] - m[3] * m[8], C = m[3] * m[7] - m[4] * m[6], D = m[0] * A + m[1] * B + m[2] * C || 1e-12; return [A / D, (m[2] * m[7] - m[1] * m[8]) / D, (m[1] * m[5] - m[2] * m[4]) / D, B / D, (m[0] * m[8] - m[2] * m[6]) / D, (m[2] * m[3] - m[0] * m[5]) / D, C / D, (m[1] * m[6] - m[0] * m[7]) / D, (m[0] * m[4] - m[1] * m[3]) / D]; }
// The photo seen another way: turned, shrunk or laid flat. G takes a spot of the new w*h picture to its spot in the photo.
function view(pyr, G, w, h) {
  var o = new Uint8ClampedArray(w * h * 4), W = pyr[0].w, H = pyr[0].h, sx = pyr.map(function (m) { return m.w / W; }), sy = pyr.map(function (m) { return m.h / H; }), D = Math.abs(G[0] * (G[4] * G[8] - G[5] * G[7]) - G[1] * (G[3] * G[8] - G[5] * G[6]) + G[2] * (G[3] * G[7] - G[4] * G[6])), top = pyr.length - 1;
  for (var y = 0, q = 0; y < h; y++) { var X = G[1] * (y + 0.5) + G[2] + G[0] * 0.5, Y = G[4] * (y + 0.5) + G[5] + G[3] * 0.5, Z = G[7] * (y + 0.5) + G[8] + G[6] * 0.5;
    for (var x = 0; x < w; x++, q += 4, X += G[0], Y += G[3], Z += G[6]) {
      o[q + 3] = 255; if (Z < 1e-6) continue; var k = 1 / Z, px = X * k, py = Y * k; if (px < 0 || py < 0 || px >= W || py >= H) continue;
      var area = D * k * k * k, l = 0; while (area > 2.6 && l < top) { area /= 4; l++; } // the size that needs the least shrinking
      var m = pyr[l], d = m.d, fx = px * sx[l] - 0.5, fy = py * sy[l] - 0.5; if (fx < 0) fx = 0; else if (fx > m.w - 1.001) fx = m.w - 1.001; if (fy < 0) fy = 0; else if (fy > m.h - 1.001) fy = m.h - 1.001;
      var ix = fx | 0, iy = fy | 0; fx -= ix; fy -= iy; var i = (iy * m.w + ix) * 4, j = i + m.w * 4, f = fx * fy, c = fx - f, e = fy - f, a = 1 - fx - e;
      o[q] = d[i] * a + d[i + 4] * c + d[j] * e + d[j + 4] * f; o[q + 1] = d[i + 1] * a + d[i + 5] * c + d[j + 1] * e + d[j + 5] * f; o[q + 2] = d[i + 2] * a + d[i + 6] * c + d[j + 2] * e + d[j + 6] * f;
    } }
  return { w: w, h: h, d: o };
}
// Which way do the straight edges in the photo run? → [[angle across, angle down], …], likeliest first. Seen at a slant the two are not quite square.
function slants(m, skip) { // skip(x, y): leave this spot out
  var w = m.w, h = m.h, d = m.d, g = new Float32Array(w * h), H = new Float64Array(180), S = new Float64Array(180), i, k, out = [];
  for (i = 0; i < g.length; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) { i = y * w + x; var gx = 2 * (g[i + 1] - g[i - 1]) + g[i + 1 - w] - g[i - 1 - w] + g[i + 1 + w] - g[i - 1 + w], gy = 2 * (g[i + w] - g[i - w]) + g[i + w - 1] - g[i - w - 1] + g[i + w + 1] - g[i - w + 1], v = Math.abs(gx) + Math.abs(gy); if (v < 50 || (skip && skip(x, y))) continue; var a = Math.atan2(gy, gx) * 57.29578; H[((Math.round(a) % 180) + 180) % 180] += Math.min(v, 260); }
  for (i = 0; i < 180; i++) for (k = -2; k <= 2; k++) S[i] += H[(i + k + 180) % 180] * (3 - Math.abs(k)) / 9;
  var low = Array.from(S).sort(function (a, b) { return a - b; })[60], used = [];
  for (var n = 0; n < 3; n++) { var best = null;
    for (i = -45; i < 45; i++) for (k = -16; k <= 16; k++) { if (used.some(function (u) { var d = Math.abs(u[0] + u[1] - 2 * i - k) / 2; return Math.min(d, 90 - d) < 8; })) continue; var p = Math.max(0, S[(i + 180) % 180] - low), q = Math.max(0, S[(i + 90 + k + 180) % 180] - low), s = Math.sqrt((p + 1) * (q + 1)) * (1 - Math.abs(k) * 0.012) + 0.15 * (p + q); if (!best || s > best[2]) best = [i, i + k, s]; }
    if (!best || (n && best[2] < 0.3 * out[0][2])) break; used.push(best); out.push(best);
  }
  return out;
}
// All cards on one page or table lie in one plane: from the outlines of those found, how does that plane lie in the photo?
// → G from the plane (one card = 1 wide, 1/ASPECT high, upright) to the photo, and where each card lies on it
function plane(quads, G, at) {
  var n = quads.length, N = 8 + 2 * (n - 1), p = G.slice(0, 8).map(function (v) { return v / G[8]; }), pos = at.map(function (a) { return a.slice(); }), base = pos[0].slice(), ch = 1 / ASPECT;
  for (var round = 0; round < 7; round++) {
    var A = new Float64Array(N * N), B = new Float64Array(N);
    for (var i = 0; i < n; i++) for (var c = 0; c < 4; c++) {
      var X = pos[i][0] + (c === 1 || c === 2 ? 1 : 0), Y = pos[i][1] + (c > 1 ? ch : 0), Z = p[6] * X + p[7] * Y + 1, px = (p[0] * X + p[1] * Y + p[2]) / Z, py = (p[3] * X + p[4] * Y + p[5]) / Z, rx = quads[i][c][0] - px, ry = quads[i][c][1] - py;
      var jx = [[0, X / Z], [1, Y / Z], [2, 1 / Z], [6, -px * X / Z], [7, -px * Y / Z]], jy = [[3, X / Z], [4, Y / Z], [5, 1 / Z], [6, -py * X / Z], [7, -py * Y / Z]];
      if (i) { var o = 8 + 2 * (i - 1); jx.push([o, (p[0] - px * p[6]) / Z], [o + 1, (p[1] - px * p[7]) / Z]); jy.push([o, (p[3] - py * p[6]) / Z], [o + 1, (p[4] - py * p[7]) / Z]); }
      [[jx, rx], [jy, ry]].forEach(function (e) { var w = 1 / (1 + Math.abs(e[1]) / 6); e[0].forEach(function (u) { B[u[0]] += w * u[1] * e[1]; e[0].forEach(function (v) { A[u[0] * N + v[0]] += w * u[1] * v[1]; }); }); });
    }
    for (i = 0; i < N; i++) A[i * N + i] = A[i * N + i] * 1.0001 + 1e-9; var s = gauss(A, B, N); if (!s) return null;
    for (i = 0; i < 8; i++) p[i] += s[i]; for (i = 1; i < n; i++) { pos[i][0] += s[8 + 2 * (i - 1)]; pos[i][1] += s[9 + 2 * (i - 1)]; }
  }
  pos[0] = base; return p.every(isFinite) ? { G: p.concat(1), at: pos } : null;
}
function gauss(A, B, n) { for (var i = 0; i < n; i++) { var m = i, j, k; for (j = i + 1; j < n; j++) if (Math.abs(A[j * n + i]) > Math.abs(A[m * n + i])) m = j; if (Math.abs(A[m * n + i]) < 1e-14) return null; if (m !== i) { for (k = i; k < n; k++) { var t = A[i * n + k]; A[i * n + k] = A[m * n + k]; A[m * n + k] = t; } t = B[i]; B[i] = B[m]; B[m] = t; } for (j = i + 1; j < n; j++) { var f = A[j * n + i] / A[i * n + i]; if (!f) continue; for (k = i; k < n; k++) A[j * n + k] -= f * A[i * n + k]; B[j] -= f * B[i]; } } for (i = n - 1; i >= 0; i--) { for (k = i + 1; k < n; k++) B[i] -= A[i * n + k] * B[k]; B[i] /= A[i * n + i]; } return B; }

// Where in this picture could a card w wide and h high lie? Adds up the edges along its four sides, for every spot at once.
// → [[score, x, y], …], best first, no two on top of each other
function outlines(M, w, h, least) {
  var W = M.w, H = M.h, S = M.sums, x, y, i, k, v;
  if (!S) { var R = 3, up = new Float32Array(W * (H + 1)), ac = new Float32Array((W + 1) * H); // an edge counts a little to either side: cards never lie quite straight
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { i = y * W + x; v = 0; for (k = -R; k <= R; k++) if (x + k >= 0 && x + k < W && M.gx[i + k] > v) v = M.gx[i + k]; up[i + W] = up[i] + v; }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { i = y * W + x; v = 0; for (k = -R; k <= R; k++) if (y + k >= 0 && y + k < H && M.gy[i + k * W] > v) v = M.gy[i + k * W]; ac[y * (W + 1) + x + 1] = ac[y * (W + 1) + x] + v; }
    S = M.sums = { up: up, ac: ac }; }
  var up1 = S.up, ac1 = S.ac, st = 3, nx = Math.floor((W - w - 1) / st) + 1, ny = Math.floor((H - h - 1) / st) + 1, out = []; if (nx < 1 || ny < 1) return out; w = Math.round(w); h = Math.round(h);
  var a = Math.round(h * 0.06), b = h - a, c = Math.round(w * 0.06), d = w - c, sc = new Float32Array(nx * ny);
  for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) { var X = x * st, Y = y * st, l = (up1[(Y + b) * W + X] - up1[(Y + a) * W + X]) / (b - a), r = (up1[(Y + b) * W + X + w] - up1[(Y + a) * W + X + w]) / (b - a), t = (ac1[Y * (W + 1) + X + d] - ac1[Y * (W + 1) + X + c]) / (d - c), u = (ac1[(Y + h) * (W + 1) + X + d] - ac1[(Y + h) * (W + 1) + X + c]) / (d - c); sc[y * nx + x] = (l + r + t + u) / 4 * 0.7 + Math.min(l, r, t, u) * 0.6; }
  for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) { v = sc[y * nx + x]; if (v < least) continue; var top = true; for (var j = Math.max(0, y - 3); top && j <= Math.min(ny - 1, y + 3); j++) for (i = Math.max(0, x - 3); i <= Math.min(nx - 1, x + 3); i++) if (sc[j * nx + i] > v || (sc[j * nx + i] === v && j * nx + i < y * nx + x)) { top = false; break; } if (top) out.push([v, x * st, y * st]); }
  return out.sort(function (m, n) { return n[0] - m[0]; });
}

// how much of an outline there is along the sides of this quad: [on average, on the weakest side], 0..1
function rim(M, q) {
  var side = [0, 1, 2, 3].map(function (k) { var a = q[k], b = q[(k + 1) % 4], G = k % 2 ? M.gx : M.gy, s = 0; for (var i = 0; i < 40; i++) { var t = 0.06 + 0.88 * (i + 0.5) / 40, x = Math.round(a[0] + (b[0] - a[0]) * t), y = Math.round(a[1] + (b[1] - a[1]) * t), v = 0; for (var o = -2; o <= 2; o++) { var X = k % 2 ? x + o : x, Y = k % 2 ? y : y + o; if (X >= 0 && Y >= 0 && X < M.w && Y < M.h) v = Math.max(v, G[Y * M.w + X]); } s += v; } return s / 40; });
  return [(side[0] + side[1] + side[2] + side[3]) / 4, Math.min(side[0], side[1], side[2], side[3])];
}

// ---- a photo of anything: one card, a binder page or two, cards laid out on a table, at any angle and any size.
// 1. One card is found wherever four edges make one. 2. Its corners tell how the page lies, so the whole photo can be laid flat:
// every other card is then upright and as large as the first. 3. Cards come in rows: look beside each one found, then at whatever is
// left, then at cards lying another way. → the cards in reading order, each {quad, flip, s, gap, m, v, at: [across, down] in card
// sizes}; .unread: outlines of cards nobody could read, .pages: rows and columns if they lie in some (see arrange)
function findAll(img, model, index, opt, step) {
  opt = opt || {}; var PX = 84, PY = PX / ASPECT, R = Math.PI / 180, W = img.w, H = img.h, name = opt.name || function (i) { return i; }, log = opt.log || function () { };
  var now = typeof performance !== 'undefined' ? function () { return performance.now(); } : Date.now, t0 = now(), most = opt.time || 9000, end = t0 + most, done = 0, got = [], pyr = halves(img);
  function tell(x) { done = Math.max(done, Math.min(0.97, x)); if (step) step(done, got.length); }
  function say(what, more) { log(what, got.length, Math.round(now() - t0) + ' ms', more || ''); }
  // ---- layers: the photo as seen through G, so that the cards looked for are upright and PX wide
  function layer(G, w, h) { var im = view(pyr, G, w, h); return { img: im, maps: edgeMaps(im), G: G, I: inverse(G) }; }
  function toPhoto(L, q) { return q.map(function (p) { return through(L.G, p); }); }
  function toLayer(L, q) { return q.map(function (p) { return through(L.I, p); }); }
  function inside(p) { return p[0] >= 0 && p[1] >= 0 && p[0] < W && p[1] < H; }
  function turned(a, f) { // cards f of the photo wide, the photo turned by a = [angle across, angle down]
    var k = f * W / PX, ux = Math.cos(a[0]) * k, uy = Math.sin(a[0]) * k, vx = -Math.sin(a[1]) * k, vy = Math.cos(a[1]) * k, b = box(fullQuad(img).map(function (p) { return through(inverse([ux, vx, 0, uy, vy, 0, 0, 0, 1]), p); })), pad = 26, x = b[0] - pad, y = b[1] - pad;
    return layer([ux, vx, x * ux + y * vx, uy, vy, x * uy + y * vy, 0, 0, 1], Math.ceil(b[2] - x + pad), Math.ceil(b[3] - y + pad));
  }
  function quarter(L) { if (!L.quarter) { var g = L.G, w = L.img.w; L.quarter = layer([g[1], -g[0], g[0] * w + g[2], g[4], -g[3], g[3] * w + g[5], g[7], -g[6], g[6] * w + g[8]], L.img.h, w); } return L.quarter; } // for cards lying on their side
  function leaning(L, a) { // turned by a about its middle
    var c = Math.cos(a), n = Math.sin(a), g = L.G, w = L.img.w, h = L.img.h, W1 = Math.ceil(Math.abs(w * c) + Math.abs(h * n)), H1 = Math.ceil(Math.abs(w * n) + Math.abs(h * c)), x = w / 2 - (c * W1 - n * H1) / 2, y = h / 2 - (n * W1 + c * H1) / 2, G = [];
    [0, 3, 6].forEach(function (r) { G.push(g[r] * c + g[r + 1] * n, g[r + 1] * c - g[r] * n, g[r] * x + g[r + 1] * y + g[r + 2]); }); return layer(G, W1, H1);
  }
  function box(q) { return [Math.min(q[0][0], q[1][0], q[2][0], q[3][0]), Math.min(q[0][1], q[1][1], q[2][1], q[3][1]), Math.max(q[0][0], q[1][0], q[2][0], q[3][0]), Math.max(q[0][1], q[1][1], q[2][1], q[3][1])]; }
  function rect(x, y, in_) { var a = (in_ || 0) * PX, b = (in_ || 0) * PY; return [[x + a, y + b], [x + PX - a, y + b], [x + PX - a, y + PY - b], [x + a, y + PY - b]]; }
  function on(L, g) { if (g.on !== L) { g.on = L; g.flat = toLayer(L, g.quad); g.box = box(g.flat); } return g; } // a found card's outline in this layer
  function over(L, q) { // lies over a card already found
    var c = centre(q), a = box(q), A = (a[2] - a[0]) * (a[3] - a[1]); return got.some(function (g) { var b = on(L, g).box, w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]), x = (b[2] - b[0]) * 0.2, y = (b[3] - b[1]) * 0.2; return w > 0 && h > 0 && (w * h > 0.35 * Math.min(A, (b[2] - b[0]) * (b[3] - b[1])) || (c[0] > b[0] + x && c[0] < b[2] - x && c[1] > b[1] + y && c[1] < b[3] - y)); });
  }
  function open(L, x, y) { return inside(through(L.G, [x + PX / 2, y + PY / 2])) && !over(L, rect(x, y, 0.27)); }
  function busy(L, x, y) { var M = L.maps, s = 0, n = 0; for (var j = Math.max(0, y + PY * 0.1 | 0); j < Math.min(M.h, y + PY * 0.9); j += 2) for (var i = Math.max(0, x + PX * 0.1 | 0); i < Math.min(M.w, x + PX * 0.9); i += 2) { var p = j * M.w + i; s += M.gx[p] + M.gy[p]; n++; } return n ? s / n : 0; } // how much there is to see at a spot
  // ---- is it a card, and which?
  function lead(m) { for (var i = 1; i < m.length; i++) if (name(m[i].i) !== name(m[0].i)) return m[0].s - m[i].s; return m.length > 1 ? m[0].s - m[m.length - 1].s : 0; } // over the next card of another name
  function glance(L, q, edge, any) { // any: it may well be upside down
    var rgb = warp(L.img, q, CW, CH, 1), v = project(model, feature(rgb)), m = search(index, v, 6), flip = false;
    if (m[0].s < 0.55 && (edge > 0.5 || any)) { var v2 = project(model, feature(flip180(rgb))), m2 = search(index, v2, 6); if (m2[0].s > m[0].s) { v = v2; m = m2; flip = true; } }
    var g = lead(m); return { L: L, quad: q, flip: flip, v: v, m: m, s: m[0].s, gap: g, hope: m[0].s + Math.min(g, 0.3), s0: Math.min(0.78, m[0].s) };
  }
  // How far the best match is ahead of any card of another name tells more than how good it is: under glare or a foil's colours a card
  // still leads by .2 and more. Bare cloth, wood or half a card can come close to that, but have no outline around them.
  // due: 2 = a card should lie right here, 1 = beside a card, 0 = anywhere, -1 = the first card, which all others are measured by
  function sure(b, due) {
    var s = b.s, g = b.gap; if (s > 0.93 || (s > 0.84 && g > 0.1) || (s > 0.79 && g > 0.24) || (s > 0.7 && g > 0.34)) return true; if (due < 0) return false;
    var r = rim(b.L.maps, b.quad), c = centre(b.quad); if (r[0] < 0.44 || r[1] < 0.2 || (s + g < 1 && busy(b.L, c[0] - PX / 2, c[1] - PY / 2) < 0.34)) return false;
    return due ? (s > 0.72 && g > 0.2) || (s > 0.62 && g > 0.25) || (due > 1 && g > 0.15 && s + g > 0.83 && s > 0.62) : r[0] > 0.5 && ((s > 0.74 && g > 0.24) || (s > 0.68 && g > 0.3));
  }
  function settle(b, due) { // polish the corners; keep it if it is a card
    var L = b.L, far = due > 0 || b.gap > 0.12; refine(L.img, model, index, b, 1); if (b.s < (far ? 0.56 : 0.68) || b.s < b.s0 + (far ? 0 : 0.02)) return false; refine(L.img, model, index, b, 2);
    if (b.s < 0.93) { var z = null; around(b.quad, b.flip).forEach(function (q) { var t = warp(L.img, q, CW, CH, 1); if (b.flip) t = flip180(t); var v = project(model, feature(t)), x = search(index, v, 1)[0].s; if (x > b.s + 0.01 && (!z || x > z.s)) z = { quad: q, flip: b.flip, v: v, s: x }; }); if (z) { refine(L.img, model, index, z, 2); b.quad = z.quad; b.v = z.v; b.s = z.s; } }
    b.m = search(index, b.v, 24); b.s = b.m[0].s; b.gap = lead(b.m); b.m = b.m.slice(0, 10); if (!sure(b, due) || over(L, b.quad)) return false;
    b.on = L; b.flat = b.quad; b.box = box(b.flat); b.quad = toPhoto(L, b.quad); b.L = null; got.push(b); if (got.length > 6) end = Math.max(end, Math.min(now() + 2500, t0 + 2 * most)); tell(done); return true;
  }
  var hopeful = function (a, b) { return b.hope - a.hope; }, first = function (a, b) { return b.s - a.s; };
  // ---- 1. the first card: every direction the edges run in, every size, best outlines first
  function look(list, n, hard) { // try these spots until one is a card
    var pool = [], had = got.length, i, k; function found() { return got.length > had || now() > end; }
    for (i = 0; i < list.length && n > 0 && !found(); i++) { var o = list[i], seen = 0; if (o.done > (hard ? 1 : 0)) continue; o.done = hard ? 2 : 1; n--; var L = o.L, cs = locate(L.img, rect(o.x, o.y), { maps: L.maps, keep: 5, band: 0.12, max: 40, tilt: 0.12 });
      for (k = 0; k < cs.length && seen < (hard ? 7 : 2) && cs[k].s > 0.2; k++) { seen++; var r = glance(L, cs[k].q, cs[k].s); if (r.s > 0.74 || (r.s > 0.58 && r.gap > 0.16)) { if (settle(r, -1)) break; } else if (r.s > 0.5) pool.push(r); }
      if (n % 12 === 0 && pool.length && !found()) { pool.sort(hopeful); settle(pool.shift(), -1); } tell(0.3 * (now() - t0) / most); }
    pool.sort(hopeful); for (i = 0; i < pool.length && i < (hard ? 14 : 6) && !found(); i++) settle(pool[i], -1);
  }
  var sizes = [0.33, 0.277, 0.232, 0.395, 0.195, 0.163, 0.137, 0.47, 0.56, 0.67, 0.8, 0.95, 0.115, 0.096].filter(function (f) { return f * W >= 48 && (f * W / ASPECT < H * 1.15 || f * W * ASPECT < H * 1.15); }), ways = slants(pyr.filter(function (l) { return Math.max(l.w, l.h) <= 1100; })[0] || pyr[pyr.length - 1]), stage = 0, spots = [], all = [];
  function next() { // goes on where it stopped, for when the first one turns out to be none
    for (; !got.length && now() < end && stage < ways.length * (sizes.length + 1); stage++) { var w = ways[stage / (sizes.length + 1) | 0], z = stage % (sizes.length + 1);
      if (z < sizes.length) { var L = turned([w[1] * R, w[0] * R], sizes[z]), here = []; outlines(L.maps, PX, PY, 0.3).slice(0, 14).forEach(function (o) { here.push({ L: L, s: o[0], x: o[1], y: o[2] }); }); outlines(L.maps, PY, PX, 0.3).slice(0, 14).forEach(function (o) { var e = { s: o[0] - 0.03, x: o[2], y: L.img.w - o[1] - PY }; Object.defineProperty(e, 'L', { get: function () { return quarter(L); } }); here.push(e); });
        spots = spots.concat(here); if (stage < sizes.length) look(here.filter(function (o) { return o.s > 0.92; }).sort(first).slice(0, 3), 3); } // as plain as that? then no need to go through all sizes first
      else { spots.sort(first); look(spots, 80); if (got.length) return; all = all.concat(spots.slice(0, 40)); spots = []; }
    }
    if (!got.length && now() < end) { all = all.concat(spots).sort(first); spots = []; look(all, 60, true); }
  }
  // ---- 2. the photo laid flat. G: from the page, in card widths, to the photo
  var G, flat, tried, blank;
  function lay(g) {
    G = g; var I = inverse(G), n = 12, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, k = 1 / PX;
    for (var a = 0; a <= n; a++) for (var b = 0; b <= n; b++) { var u = through(I, [W * a / n, H * b / n]), z = (G[6] * u[0] + G[7] * u[1] + G[8]) / G[8]; if (z < 0.4 || z > 2.5 || Math.abs(u[0]) > 13 || Math.abs(u[1]) > 16) continue; x0 = Math.min(x0, u[0]); y0 = Math.min(y0, u[1]); x1 = Math.max(x1, u[0]); y1 = Math.max(y1, u[1]); }
    x0 -= 0.3; y0 -= 0.3; x1 += 0.3; y1 += 0.3; var F = [G[0] * k, G[1] * k, G[0] * x0 + G[1] * y0 + G[2], G[3] * k, G[4] * k, G[3] * x0 + G[4] * y0 + G[5], G[6] * k, G[7] * k, G[6] * x0 + G[7] * y0 + G[8]];
    flat = layer(F.map(function (v) { return v / F[8]; }), Math.ceil((x1 - x0) * PX), Math.ceil((y1 - y0) * PX)); tried.forEach(function (t) { t.to = through(flat.I, t.at); });
  }
  function better() { // the more cards, the better they tell how the page lies
    if (got.length < 2) return; var I = inverse(G), p = plane(got.map(function (g) { return g.quad; }), G, got.map(function (g) { var c = through(I, centre(g.quad)); return [c[0] - 0.5, c[1] - 0.5 / ASPECT]; })); if (p) lay(p.G);
  }
  // ---- 3. all the others. steps: from one card to the next, across and down, learned from those found; even: they agree, or it is a binder page's usual one
  function steps() {
    var C = got.map(function (g) { return centre(on(flat, g).flat); }); return [PX, PY].map(function (size, a) { var l = [], usual = a ? 1.085 : 1.11;
      C.forEach(function (c, i) { var b = null; C.forEach(function (d, j) { var u = d[a] - c[a]; if (i !== j && u > size * 0.85 && u < size * 1.6 && Math.abs(d[1 - a] - c[1 - a]) < (a ? PX : PY) * 0.3 && (!b || u < b[a])) b = [d[0] - c[0], d[1] - c[1]]; }); if (b) l.push(b); }); if (!l.length) return null;
      var m = [0, 1].map(function (k) { return l.map(function (v) { return v[k]; }).sort(function (a, b) { return a - b; })[l.length >> 1]; }); m.even = l.length > 1 ? l.filter(function (v) { return dist(v, m) > PX * 0.09; }).length <= l.length * 0.25 : Math.abs(m[a] / size - usual) < 0.035 && Math.abs(m[1 - a]) < PX * 0.04; return m; });
  }
  function tryAt(x, y, band, due, any) { // is there a card about here?
    var cs = locate(flat.img, rect(x, y), { maps: flat.maps, keep: 5, band: band, max: 40, tilt: 0.09 }), used = [], pool = [], full = busy(flat, x, y), edge = cs[0] ? cs[0].s : 0, i, j, k; cs.unshift({ s: 0.3, q: rect(x, y) });
    cs.forEach(function (c) { if (used.length > 5 || used.some(function (s) { return s.every(function (p, k) { return dist(p, c.q[k]) < 0.05 * PX; }); }) || over(flat, c.q)) return; used.push(c.q); pool.push(glance(flat, c.q, c.s, any)); });
    pool.sort(hopeful); for (k = 0; k < 3 && pool[k] && pool[k].hope > (full < 0.28 && edge < 0.5 ? 0.75 : due ? 0.55 : 0.6); k++) if (!over(flat, pool[k].quad) && settle(pool[k], due ? 2 : 1)) return true;
    if (!due) return false; blank.push({ quad: toPhoto(flat, cs[1] && edge > 0.6 ? cs[1].q : rect(x, y)), edge: edge, full: full }); if (edge < 0.5 && full < 0.3) return false;
    for (pool = [], j = -2; j < 3; j++) for (i = -2; i < 3; i++) pool.push(glance(flat, rect(x + i * PX * 0.035, y + j * PX * 0.035), 0, any)); // its edges may be lost in glare: feel for it around where it should lie
    pool.sort(hopeful); for (k = 0; k < 2; k++) if (pool[k].hope > 0.55 && settle(pool[k], 2)) return true; return false;
  }
  function beside(due) { // the four spots around each card found. due: only where the steps are known, but then look harder
    for (var i = 0; i < got.length && now() < end; i++) { var c = centre(on(flat, got[i]).flat), st = steps();
      for (var d = 0; d < 4 && now() < end; d++) { var a = d >> 1, to = d % 2 ? -1 : 1, s = st[a], known = s && s.even; if (due && !known) continue; var list = known ? [s] : (s ? [s] : []).concat((a ? [1.04, 1.16, 1.3] : [1.05, 1.2, 1.38]).map(function (k) { return a ? [0, PY * k] : [PX * k, 0]; }));
        for (var k = 0; k < list.length; k++) { var p = [c[0] + to * list[k][0], c[1] + to * list[k][1]], x = p[0] - PX / 2, y = p[1] - PY / 2; if (!open(flat, x, y) || tried.some(function (t) { return t.due === due && dist(t.to, p) < PX * 0.09; })) continue; tried.push({ to: p, at: through(flat.G, p), due: due }); if (busy(flat, x, y) > 0.16 && tryAt(x, y, known ? 0.12 : 0.16, due, got[i].flip)) break; } }
      tell(0.3 + 0.5 * i / got.length); }
  }
  function comb(L, least, n) { // whatever is left, wherever four edges make a card of this size. L: the flat photo, or that turned
    var list = [], had = got.length, miss = 0; [1, 0.93, 1.08].forEach(function (z) { outlines(L.maps, PX * z, PY * z, least).slice(0, 60).forEach(function (o) { list.push({ s: o[0], x: o[1] + PX * (z - 1) / 2, y: o[2] + PY * (z - 1) / 2 }); }); }); list.sort(first);
    for (var i = 0; i < list.length && n > 0 && miss < 13 && now() < end; i++) { var o = list[i], pool = [], cs; if (!open(L, o.x, o.y)) continue; n--; cs = locate(L.img, rect(o.x, o.y), { maps: L.maps, keep: 5, band: 0.12, max: 40, tilt: 0.12 });
      for (var k = 0; k < cs.length && pool.length < 3 && cs[k].s > 0.2; k++) if (!over(L, cs[k].q)) pool.push(glance(L, cs[k].q, cs[k].s)); pool.sort(hopeful); if (!(pool.length && pool[0].hope > 0.6 && settle(pool[0], 0)) && o.s < 0.5) miss++; tell(done + 0.004); }
    return got.length > had;
  }
  function unfold() { // everything, starting from the one card found
    var h = homography(got[0].quad), a = ASPECT, pass; tried = []; blank = []; lay([h[0], h[1] * a, h[2], h[3], h[4] * a, h[5], h[6], h[7] * a, 1]); beside(false); better(); say('beside');
    for (pass = 0; pass < 3 && now() < end; pass++) { beside(true); say('due'); if (comb(flat, pass ? 0.3 : 0.42, 60)) { beside(false); better(); } else if (pass) break; } say('rest');
    // which way do the edges run where no card has been found? There may be cards lying another way
    if (now() < end) { got.forEach(function (g) { on(flat, g); }); var others = slants(flat.img, function (x, y) { return got.some(function (g) { return x > g.box[0] - 6 && x < g.box[2] + 6 && y > g.box[1] - 6 && y < g.box[3] + 6; }); }); comb(quarter(flat), 0.6, 20); others.forEach(function (w) { var a = (w[0] + w[1]) / 2; if (Math.abs(a) < 6 || now() > end) return; var L = leaning(flat, a * R); comb(L, 0.5, 25); comb(quarter(L), 0.6, 12); }); say('other ways'); }
  }
  // ---- go. A lone doubtful card may be a mistake: see whether another one makes more of the photo
  var best = null; for (var go = 0; go < 3; go++) { next(); if (!got.length) break; say('first', name(got[0].m[0].i) + ' ' + got[0].s.toFixed(2)); unfold(); var it = { got: got, flat: flat, blank: blank }; if (!best || got.length > best.got.length || (got.length === best.got.length && got[0].s > best.got[0].s)) best = it; if (got.length > 1 || got[0].s > 0.9 || now() > end) break; got = []; }
  if (!best) { got = []; got.unread = []; got.pages = []; return got; }
  got = best.got; flat = best.flat; var spot = function (q) { var c = centre(toLayer(flat, q)); return [c[0] / PX, c[1] / PY]; }; got.forEach(function (g) { g.at = spot(g.quad); }); var down = got.filter(function (g) { return g.flip; }).length * 2 > got.length ? -1 : 1; // the photo was held upside down
  // spots where a card should be and something is, but nobody could read it
  var unread = []; best.blank.forEach(function (b) { if (!((b.edge > 0.62 && b.full > 0.28) || (b.edge > 0.42 && b.full > 0.38))) return; b.at = spot(b.quad); if (!over(flat, toLayer(flat, b.quad)) && !unread.some(function (o) { return Math.abs(o.at[0] - b.at[0]) < 0.5 && Math.abs(o.at[1] - b.at[1]) < 0.5; })) unread.push(b); });
  // reading order: rows, then left to right
  got.concat(unread).forEach(function (g) { g.at = [g.at[0] * down, g.at[1] * down]; }); got.sort(function (a, b) { return a.at[1] - b.at[1]; }); var rows = []; got.forEach(function (g) { var r = rows[rows.length - 1]; if (r && g.at[1] - r[0].at[1] < 0.5) r.push(g); else rows.push([g]); }); rows.forEach(function (r) { r.sort(function (a, b) { return a.at[0] - b.at[0]; }); });
  got = [].concat.apply([], rows); got.unread = unread; got.pages = arrange(got.map(function (g) { return g.at; }), unread.map(function (g) { return g.at; })); got.pages.forEach(function (P) { P.quads = P.spots.map(function (s) { var q = toPhoto(flat, rect(s[0] * down * PX - PX / 2, s[1] * down * PY - PY / 2)); return down < 0 ? [q[2], q[3], q[0], q[1]] : q; }); }); say('unread ' + unread.length, best.blank.map(function (b) { return b.edge.toFixed(2) + '/' + b.full.toFixed(2); }).join('  ')); return got;
}
// Rows and columns, if the cards lie in some. at: where each card lies, in card sizes; more: the same for those not read.
// → [{cols, rows, cells: [n, …], spots: [[across, down], …]}, …], one for each page of an open binder. n = which card, -1 = none, at.length + k = more[k];
// spots: where each pocket lies. [] if they just lie about
function arrange(at, more) {
  var A = at.concat(more || []), n = A.length; if (at.length < 2) return [];
  function lines(k) { // the columns (k = 0) or rows (1): [middle, …], or null if the cards don't line up
    var l = A.map(function (a, i) { return [a[k], i]; }).sort(function (a, b) { return a[0] - b[0]; }), out = []; l.forEach(function (x) { var o = out[out.length - 1]; if (o && x[0] - o.last < 0.42) { o.last = x[0]; o.sum += x[0]; o.n++; } else out.push(o = { from: x[0], last: x[0], sum: x[0], n: 1 }); o.of = o.of || []; o.of.push(x[1]); });
    return out.some(function (o) { return o.last - o.from > 0.5; }) ? null : out.map(function (o) { return { x: o.sum / o.n, of: o.of }; });
  }
  var X = lines(0), Y = lines(1); if (!X || !Y) return [];
  function gaps(l, usual) { var d = []; for (var i = 1; i < l.length; i++) d.push(l[i].x - l[i - 1].x); var near = d.filter(function (v) { return v < 1.45; }).sort(function (a, b) { return a - b; }); return { d: d, step: near.length ? near[near.length >> 1] : usual }; }
  var gx = gaps(X, 1.11), gy = gaps(Y, 1.085), col = [], row = [], pg = 0, c = 0, r = 0, i, cut = [];
  // a wider gap between two columns: empty pockets if it is a whole number of steps, else the middle of the binder
  gx.d.forEach(function (d, i) { var k = d / gx.step; if (d > 1.45 && (Math.abs(k - Math.round(k)) > 0.14 || k > 3.5)) cut.push(i + 1); });
  if (!cut.length && X.length === 6 && gx.d[2] > 1.45 && gx.d.filter(function (d) { return d > 1.45; }).length === 1) cut.push(3); // three and three
  X.forEach(function (o, i) { if (i) { if (cut.indexOf(i) >= 0) { pg++; c = 0; } else c += Math.max(1, Math.round(gx.d[i - 1] / gx.step)); } o.of.forEach(function (j) { col[j] = [pg, c]; }); });
  Y.forEach(function (o, i) { if (i) r += Math.max(1, Math.round(gy.d[i - 1] / gy.step)); o.of.forEach(function (j) { row[j] = r; }); }); if (r > 9) return [];
  // where the pockets of a column (or row) lie: at its cards, or as far on from the nearest ones as the steps say
  function mids(l, no, step, page) { var known = l.map(function (o, i) { return no(o, i); }).filter(function (v) { return v[0] === page; }); return function (n) { var b = known.slice().sort(function (p, q) { return Math.abs(p[1] - n) - Math.abs(q[1] - n); })[0]; return b[2] + (n - b[1]) * step; }; }
  var pages = []; for (i = 0; i <= pg; i++) { var w = 0; col.forEach(function (v) { if (v[0] === i) w = Math.max(w, v[1] + 1); }); var cells = []; for (var z = 0; z < w * (r + 1); z++) cells.push(-1); var mx = mids(X, function (o) { return [col[o.of[0]][0], col[o.of[0]][1], o.x]; }, gx.step, i), my = mids(Y, function (o) { return [0, row[o.of[0]], o.x]; }, gy.step, 0); pages.push({ cols: w, rows: r + 1, cells: cells, spots: cells.map(function (_, z) { return [mx(z % w), my(z / w | 0)]; }) }); }
  for (i = 0; i < n; i++) { var P = pages[col[i][0]], q = row[i] * P.cols + col[i][1]; if (P.cells[q] >= 0) return []; P.cells[q] = i; } // two on one spot: they just lie about
  var full = 0, room = 0; pages.forEach(function (P) { room += P.cells.length; P.cells.forEach(function (v) { if (v >= 0) full++; }); if (P.cols > 6) room = 1e9; }); return full < room * 0.3 ? [] : pages;
}

var api = { VERSION: VERSION, CW: CW, CH: CH, DIM: DIM, homography: homography, mapPt: mapPt, subQuad: subQuad, warp: warp, fullQuad: fullQuad, blur: blur, shrink: shrink, feature: feature, flip180: flip180, project: project, search: search,
  edgeMaps: edgeMaps, locate: locate, read: read, family: family, kin: kin, grow: grow, dist: dist, dotRow: dotRow, ASPECT: ASPECT, sheet: sheet, tell: tell, align: align, which: which, ontoSheet: ontoSheet, TW: TW, TH: TH, load: load, light: light, findAll: findAll, arrange: arrange };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CardEye = api;
})(typeof self !== 'undefined' ? self : this);
