/* Made-up photos of binder pages for the tests: cards in plastic pockets, seen by a hand-held phone at an angle, with glare,
   curled pages, empty pockets and a table around it. Everything is measured in millimetres on the page, then photographed.
   photo(cards, opt, r) → {w, h, d (RGBA), truth: [{n: which card, quad, page, row, col}]}   cards: pictures {w,h,d} */
(function (root) {
'use strict';
var CW = 63, CH = 88;
function rng(seed) { var s = (seed * 2654435761 >>> 0) || 1; function r() { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; } for (var i = 0; i < 8; i++) r(); r.n = function () { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r()); }; r.in = function (a, b) { return a + (b - a) * r(); }; return r; }
// smooth noise from a small grid of random numbers
function clouds(r, n) { var g = new Float32Array(n * n); for (var i = 0; i < g.length; i++) g[i] = r(); return function (x, y) { x = ((x % n) + n) % n; y = ((y % n) + n) % n; var i = x | 0, j = y | 0, a = x - i, b = y - j, i1 = (i + 1) % n, j1 = (j + 1) % n; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (g[j * n + i] * (1 - a) + g[j * n + i1] * a) * (1 - b) + (g[j1 * n + i] * (1 - a) + g[j1 * n + i1] * a) * b; }; }

/* opt: cols, rows, pages (1 or 2 side by side), w, h (of the photo), roll (degrees, any), tilt (degrees, how far from straight above), glare 0..1,
   curl (mm), empty (share of pockets), sleeve (mm), loose (mm a card may sit off its spot), fill (share of the photo the page takes), pocket 0/1 (0 = cards on a table), flips (share upside down), back: page colour */
function photo(cards, opt, r) {
  var o = opt, cols = o.cols || 3, rows = o.rows || 3, pages = o.pages || 1, W = o.w || 1500, H = o.h || 2000, pocket = o.pocket == null ? 1 : o.pocket;
  var px = o.pitchX || (pocket ? 70 : 74), py = o.pitchY || (pocket ? 95.5 : 100), mx = pocket ? 10 : 14, my = pocket ? 9 : 14, gut = pages > 1 ? 34 : 0; // the rings sit between two pages
  var PW = cols * px + 2 * mx, PH = rows * py + 2 * my, TW = pages * PW + (pages - 1) * gut, spots = [], n = 0;
  for (var g = 0; g < pages; g++) for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++) {
    var hole = r() < (o.empty || 0), cx = g * (PW + gut) + mx + (i + 0.5) * px, cy = my + (j + 0.5) * py, L = o.loose == null ? 1.6 : o.loose;
    spots.push({ page: g, row: j, col: i, x: cx, y: cy, hole: hole, n: hole ? -1 : n % cards.length, dx: r.in(-L, L), dy: pocket ? r.in(-L * 0.4, L) : r.in(-L, L), a: r.n() * (pocket ? 0.35 : 0.9) * L * Math.PI / 180 + (r() < (o.flips || 0) ? Math.PI : 0), foil: r() < (o.foil == null ? 0.12 : o.foil) ? 0.12 + 0.3 * r() : 0, fp: r() * 6, streaks: [] });
    if (!hole) n++;
  }
  var gl = o.glare == null ? 0.5 : o.glare;
  if (pocket) spots.forEach(function (s) { for (var k = r() * 3.4 * gl + 0.3 | 0; k > 0; k--) { var a = r() < 0.6 ? r.in(-0.5, 0.5) : r.in(0, 3.14); s.streaks.push({ x: r.in(-28, 28), y: r.in(-42, 42), c: Math.cos(a), s: Math.sin(a), len: r.in(10, 46), wid: r.in(0.8, 4.5), bow: r.in(-0.012, 0.012), v: r.in(60, 330) * (0.4 + gl) }); } });
  // the lamp or window mirrored in the whole page
  var lamps = []; if (pocket || r() < 0.3) for (i = 0; i < 2; i++) if (r() < 0.35 + gl * 0.6) lamps.push({ x: r() * TW, y: r() * PH, rx: r.in(10, 24 + 50 * gl), ry: r.in(8, 20 + 34 * gl), v: r.in(30, 90 + 260 * gl), box: r() < 0.4 });
  var pageC = o.back || (pocket ? [[16, 16, 18], [22, 24, 30], [205, 205, 208], [120, 122, 126], [60, 50, 46]][r() * 5 | 0] : null), cover = [r.in(10, 90), r.in(10, 90), r.in(10, 100)], wood = [r.in(60, 190), r.in(45, 150), r.in(30, 120)], cl = clouds(r, 16), grain = r.in(0.02, 0.16), veil = pocket ? r.in(4, 26) * (0.5 + gl) : 0, sl = o.sleeve || 0, slc = [r.in(5, 60), r.in(5, 60), r.in(5, 70)];
  // the camera: looks at the middle of the page from f times its size away
  var roll = (o.roll || 0) * Math.PI / 180, tilt = (o.tilt || 0) * Math.PI / 180, dir = o.dir == null ? r() * 6.283 : o.dir, fill = o.fill || 0.86, foc = 1.35, cr = Math.abs(Math.cos(roll)), sr = Math.abs(Math.sin(roll)), nw = TW * cr + PH * sr, nh = TW * sr + PH * cr, mm = Math.min(W / nw, H / nh) * fill, F = foc * Math.max(W, H), D = F / mm; // px per mm in the middle
  var ox = r.n() * 0.02 * W, oy = r.n() * 0.02 * H, ct = Math.cos(tilt), st = Math.sin(tilt), cd = Math.cos(dir), sd = Math.sin(dir), cR = Math.cos(roll), sR = Math.sin(roll), curl = o.curl || 0;
  // page (x right, y down, z up towards the lens, from its middle) → photo
  function see(x, y, z) { // tilt about the axis across `dir`
    var u = x * cd + y * sd, v = -x * sd + y * cd, u2 = u * ct - z * st, z2 = u * st + z * ct, X = u2 * cd - v * sd, Y = u2 * sd + v * cd, k = F / (D - z2), a = X * cR - Y * sR, b = X * sR + Y * cR; return [W / 2 + ox + a * k, H / 2 + oy + b * k];
  }
  function rise(x) { if (!curl) return 0; var q = pages > 1 ? Math.min(1, Math.abs(x) / (TW / 2)) : (x / TW + 0.5); return curl * Math.sin(Math.PI * Math.pow(q < 0 ? 0 : q > 1 ? 1 : q, 0.75)); }
  // photo → page: cut the ray with the plane, then with the curled surface
  function hit(X, Y) {
    var a = (X - W / 2 - ox) / F, b = (Y - H / 2 - oy) / F, x = a * cR + b * sR, y = -a * sR + b * cR, z = 0, p = 0, q = 0;
    for (var k = 0; k < (curl ? 4 : 1); k++) { // point at depth t along the ray, in the tilted frame: u2 = t*xu, v = t*xv, D - z2 = t
      var xu = x * cd + y * sd, xv = -x * sd + y * cd; // u2 = u ct - z st = t xu; u st + z ct = D - t
      var t = (D - z / ct - 0) / (1 + xu * st / ct); if (z) t = (D * ct - z) / (ct + xu * st); var u = (t * xu + z * st) / ct, v = t * xv; p = u * cd - v * sd; q = u * sd + v * cd; if (!curl) break; z = rise(p);
    }
    return [p, q];
  }
  var out = new Float32Array(W * H * 3), idx = {}; spots.forEach(function (s) { idx[s.page + '|' + s.row + '|' + s.col] = s; s.c = Math.cos(s.a); s.s = Math.sin(s.a); });
  var truth = spots.filter(function (s) { return !s.hole; }).map(function (s) { return { n: s.n, page: s.page, row: s.row, col: s.col, foil: !!s.foil, quad: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { var u = c[0] * CW / 2, v = c[1] * CH / 2, x = s.x + s.dx + u * s.c - v * s.s - TW / 2, y = s.y + s.dy + u * s.s + v * s.c - PH / 2; return see(x, y, rise(x)); }) }; });
  for (var Y = 0; Y < H; Y++) for (var X = 0; X < W; X++) {
    var h = hit(X + 0.5, Y + 0.5), x = h[0] + TW / 2, y = h[1] + PH / 2, e = (Y * W + X) * 3, R, G, B, add = 0;
    var gp = pages > 1 ? (x > PW + gut / 2 ? 1 : 0) : 0, lx = x - gp * (PW + gut), inPage = lx >= 0 && lx <= PW && y >= 0 && y <= PH;
    if (!inPage) {
      var edge = pocket ? 14 : 0, onCover = pocket && x > -edge && x < TW + edge && y > -edge && y < PH + edge;
      if (onCover) { var t0 = 0.85 + 0.3 * cl(x * 0.8, y * 0.8); R = cover[0] * t0; G = cover[1] * t0; B = cover[2] * t0; if (pages > 1 && Math.abs(x - TW / 2) < 1.6 && y > 40 && ((y + 20) % (PH / 3)) < 14) { R = G = B = 190; } }
      else { var w0 = 1 + grain * (cl(x * 0.05, y * 0.9) * 2 - 1) * 2 + 0.05 * (cl(x * 0.6, y * 0.3) - 0.5); R = wood[0] * w0; G = wood[1] * w0; B = wood[2] * w0; }
    } else {
      var ci = Math.floor((lx - mx) / px), cj = Math.floor((y - my) / py), s = idx[gp + '|' + cj + '|' + ci];
      if (pageC) { var pt = 0.92 + 0.16 * cl(x * 0.3, y * 0.3); R = pageC[0] * pt; G = pageC[1] * pt; B = pageC[2] * pt; } else { var w1 = 1 + grain * (cl(x * 0.05, y * 0.9) * 2 - 1) * 2; R = wood[0] * w1; G = wood[1] * w1; B = wood[2] * w1; }
      // cards laid on a table may reach over the border of their spot
      var near = [s]; if (!pocket) near = [s, idx[gp + '|' + cj + '|' + (ci + ((lx - mx) / px - ci > 0.5 ? 1 : -1))], idx[gp + '|' + (cj + ((y - my) / py - cj > 0.5 ? 1 : -1)) + '|' + ci]];
      for (var z = 0; z < near.length; z++) { s = near[z]; if (!s) continue;
        var ax = x - s.x - s.dx, ay = y - s.y - s.dy, u = ax * s.c + ay * s.s, v = -ax * s.s + ay * s.c, au = Math.abs(u), av = Math.abs(v);
        if (!s.hole && au < CW / 2 + sl && av < CH / 2 + sl) {
          var ru = au - (CW / 2 - 2.6), rv = av - (CH / 2 - 2.6);
          if (au < CW / 2 && av < CH / 2 && !(ru > 0 && rv > 0 && ru * ru + rv * rv > 6.76)) { var im = cards[s.n], fx = (u / CW + 0.5) * im.w - 0.5, fy = (v / CH + 0.5) * im.h - 0.5; fx = fx < 0 ? 0 : fx > im.w - 1.01 ? im.w - 1.01 : fx; fy = fy < 0 ? 0 : fy > im.h - 1.01 ? im.h - 1.01 : fy; var i0 = fx | 0, j0 = fy | 0, a1 = fx - i0, b1 = fy - j0, q0 = (j0 * im.w + i0) * 4, q1 = q0 + im.w * 4, k0 = (1 - a1) * (1 - b1), k1 = a1 * (1 - b1), k2 = (1 - a1) * b1, k3 = a1 * b1, D0 = im.d; R = D0[q0] * k0 + D0[q0 + 4] * k1 + D0[q1] * k2 + D0[q1 + 4] * k3; G = D0[q0 + 1] * k0 + D0[q0 + 5] * k1 + D0[q1 + 1] * k2 + D0[q1 + 5] * k3; B = D0[q0 + 2] * k0 + D0[q0 + 6] * k1 + D0[q1 + 2] * k2 + D0[q1 + 6] * k3;
            if (s.foil) { var f = (u * 0.06 + v * 0.045 + s.fp); R *= 1 + s.foil * Math.sin(f); G *= 1 + s.foil * Math.sin(f + 2.1); B *= 1 + s.foil * Math.sin(f + 4.2); } }
          else if (sl) { R = slc[0]; G = slc[1]; B = slc[2]; }
          else if (!pageC) { R *= 0.8; G *= 0.8; B *= 0.8; }
        } else if (!s.hole && au < CW / 2 + sl + 1.2 && av < CH / 2 + sl + 1.2) { R *= 0.72; G *= 0.72; B *= 0.72; } // its shadow
      }
      s = near[0];
      if (pocket) {
        // the welds around each pocket, and the edge of its opening
        var wx = Math.abs(((lx - mx) / px - Math.round((lx - mx) / px)) * px), wy = Math.abs(((y - my) / py - Math.round((y - my) / py)) * py); if (wx < 0.8 || wy < 0.8) add += 16 + 26 * cl(x * 1.7, y * 1.7); else if (s && Math.abs(y - s.y + 45.6) < 0.35) add += 22;
        add += veil * (0.6 + 0.8 * cl(x * 0.02 + 3, y * 0.02));
        if (s) for (var k5 = 0; k5 < s.streaks.length; k5++) { var S = s.streaks[k5], ex = x - s.x - S.x, ey = y - s.y - S.y, al = ex * S.c + ey * S.s, ac = -ex * S.s + ey * S.c + S.bow * al * al; if (Math.abs(al) < S.len * 1.6 && Math.abs(ac) < S.wid * 3) add += S.v * Math.exp(-al * al / (S.len * S.len * 0.5) - ac * ac / (S.wid * S.wid)); }
      }
    }
    for (var k6 = 0; k6 < lamps.length; k6++) { var P = lamps[k6], lxx = (x - P.x) / P.rx, lyy = (y - P.y) / P.ry, m = P.box ? Math.max(Math.abs(lxx), Math.abs(lyy)) : Math.sqrt(lxx * lxx + lyy * lyy); if (m < 2 && inPage) { m = P.box ? 1 / (1 + Math.exp((m - 1) * 14)) : Math.exp(-m * m); add += P.v * m * (0.75 + 0.5 * cl(x * 0.25, y * 0.12)); } }
    out[e] = R + add; out[e + 1] = G + add; out[e + 2] = B + add * 0.96;
  }
  // the phone: white balance, light falling off, a little blur, noise
  var wb = [1 + r.n() * 0.07, 1, 1 + r.n() * 0.09], ex2 = r.in(0.72, 1.12), gx = r.n() * 0.22, gy = r.n() * 0.22, sig = o.blur == null ? r.in(0.4, 1.1) : o.blur, noise = r.in(1.5, 6), d = new Uint8ClampedArray(W * H * 4), ke = [], kr = Math.max(1, Math.ceil(sig * 2.2)), ks = 0, t, tmp = new Float32Array(out.length);
  for (i = -kr; i <= kr; i++) { t = Math.exp(-i * i / (2 * sig * sig)); ke.push(t); ks += t; } ke = ke.map(function (v) { return v / ks; });
  for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) for (var c = 0; c < 3; c++) { t = 0; for (i = -kr; i <= kr; i++) { var xx = X + i; xx = xx < 0 ? 0 : xx >= W ? W - 1 : xx; var vv = out[(Y * W + xx) * 3 + c]; t += (vv > 300 ? 300 : vv) * ke[i + kr]; } tmp[(Y * W + X) * 3 + c] = t; }
  for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) { var li = ex2 * (1 + gx * (X / W - 0.5) * 2 + gy * (Y / H - 0.5) * 2), p4 = (Y * W + X) * 4, nn = (r() + r() + r() - 1.5) * noise; for (c = 0; c < 3; c++) { t = 0; for (i = -kr; i <= kr; i++) { var yy = Y + i; yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy; t += tmp[(yy * W + X) * 3 + c] * ke[i + kr]; } d[p4 + c] = t * li * wb[c] + nn + (r() - 0.5) * noise * 0.7; } d[p4 + 3] = 255; }
  return { w: W, h: H, d: d, truth: truth };
}
var api = { rng: rng, photo: photo, clouds: clouds }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BinderScene = api;
})(typeof self !== 'undefined' ? self : this);
