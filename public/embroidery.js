/* ==========================================================
   EEEmbroidery: turns a design picture into a starter .DST
   embroidery file (Tajima format, read by almost every machine
   and embroidery program).

   This is automatic digitizing: every colour area becomes a
   tatami fill. It's a quick starting point, not a hand-digitized
   file. Always open it in your embroidery software and check it
   (density, underlay, small lettering) before sewing.

   var r = EEEmbroidery.toDST(canvas, mmPerPixel, "NAME");
   r.blob   -> the .dst file
   r.colors -> thread colours in sewing order ["#1F2A44", ...]
   r.stitches, r.widthMm, r.heightMm
   ========================================================== */
(function () {
  "use strict";

  var MAX_COLORS = 8;

  /* ---------- 1. group the picture's colours into a few threads ---------- */
  // Only "inside" pixels vote for thread colours: soft edges where two
  // colours blend would otherwise each become an extra thread.
  function palette(px, n, W) {
    var counts = {};
    function same(i, j) {
      if (j < 0 || j >= n || px[j * 4 + 3] < 200) return false;
      return Math.abs(px[i * 4] - px[j * 4]) + Math.abs(px[i * 4 + 1] - px[j * 4 + 1]) + Math.abs(px[i * 4 + 2] - px[j * 4 + 2]) < 24;
    }
    for (var i = 0; i < n; i++) {
      if (px[i * 4 + 3] < 200) continue;
      var x = i % W;
      if (x === 0 || x === W - 1 || !same(i, i - 1) || !same(i, i + 1) || !same(i, i - W) || !same(i, i + W)) continue;
      var key = ((px[i * 4] >> 4) << 8) | ((px[i * 4 + 1] >> 4) << 4) | (px[i * 4 + 2] >> 4);
      counts[key] = (counts[key] || 0) + 1;
    }
    var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    var centers = [];
    keys.forEach(function (k) {
      k = +k;
      var c = [((k >> 8) & 15) * 16 + 8, ((k >> 4) & 15) * 16 + 8, (k & 15) * 16 + 8], cnt = counts[k];
      var best = -1, bd = 1e9;
      centers.forEach(function (m, j) {
        var d = Math.pow(m.r - c[0], 2) + Math.pow(m.g - c[1], 2) + Math.pow(m.b - c[2], 2);
        if (d < bd) { bd = d; best = j; }
      });
      if (best >= 0 && (bd < 52 * 52 || centers.length >= MAX_COLORS)) {
        var m = centers[best], t = m.n + cnt;
        m.r = (m.r * m.n + c[0] * cnt) / t; m.g = (m.g * m.n + c[1] * cnt) / t; m.b = (m.b * m.n + c[2] * cnt) / t; m.n = t;
      } else centers.push({ r: c[0], g: c[1], b: c[2], n: cnt });
    });
    var total = centers.reduce(function (s, m) { return s + m.n; }, 0);
    // drop specks of colour that cover almost nothing
    return centers.filter(function (m) { return m.n / total > 0.01; });
  }

  function label(px, n, centers) {
    var lab = new Int16Array(n).fill(-1), counts = centers.map(function () { return 0; });
    for (var i = 0; i < n; i++) {
      if (px[i * 4 + 3] < 128) continue;
      var best = 0, bd = 1e9;
      for (var j = 0; j < centers.length; j++) {
        var m = centers[j];
        var d = Math.pow(m.r - px[i * 4], 2) + Math.pow(m.g - px[i * 4 + 1], 2) + Math.pow(m.b - px[i * 4 + 2], 2);
        if (d < bd) { bd = d; best = j; }
      }
      lab[i] = best; counts[best]++;
    }
    return { lab: lab, counts: counts };
  }

  /* ---------- 2. tatami fill, area by area ---------- */
  function stitchPlan(lab, W, H, order, mmPerPx) {
    var rowPx = Math.max(1, Math.round(0.45 / mmPerPx));   // row spacing about 0.45 mm
    var lenPx = Math.max(2, Math.round(3.0 / mmPerPx));    // stitch length about 3 mm
    var travel = 2.0 / mmPerPx;                            // stitch over gaps under 2 mm, jump the rest
    var minArea = Math.pow(0.8 / mmPerPx, 2);              // skip specks under ~0.8 mm
    var comp = new Int32Array(W * H).fill(-1);
    var blocks = [];                                       // [{ color, points:[{x,y,jump}] }]

    order.forEach(function (c) {
      var pts = [];
      for (var start = 0; start < W * H; start++) {
        if (lab[start] !== c || comp[start] >= 0) continue;
        // flood fill one connected area
        var id = start, stack = [start], cells = [];
        comp[start] = id;
        while (stack.length) {
          var p = stack.pop(); cells.push(p);
          var x = p % W, y = (p - x) / W;
          var nb = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
          for (var k = 0; k < 4; k++) { var q = nb[k]; if (q >= 0 && comp[q] < 0 && lab[q] === c) { comp[q] = id; stack.push(q); } }
        }
        if (cells.length < minArea) continue;
        var y0 = H, y1 = 0, x0 = W, x1 = 0;
        cells.forEach(function (p) { var x = p % W, y = (p - x) / W; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x; });
        var row = 0, first = true;
        for (var yy = y0; yy <= y1; yy += rowPx, row++) {
          var runs = [], inRun = false, rs = 0;
          for (var xx = x0; xx <= x1 + 1; xx++) {
            var on = xx <= x1 && comp[yy * W + xx] === id;
            if (on && !inRun) { inRun = true; rs = xx; }
            if (!on && inRun) { inRun = false; if (xx - rs >= 1) runs.push([rs, xx - 1]); }
          }
          if (row % 2) runs.reverse();
          runs.forEach(function (r) {
            var dir = row % 2 ? -1 : 1, a = dir > 0 ? r[0] : r[1], b = dir > 0 ? r[1] : r[0];
            var last = pts[pts.length - 1];
            var jump = first || !last || Math.hypot(last.x - a, last.y - yy) > travel;
            pts.push({ x: a, y: yy, jump: jump });
            first = false;
            // stitches along the row, staggered so rows don't line up
            var off = ((row % 3) / 3) * lenPx, d = Math.abs(b - a);
            for (var s = off || lenPx; s < d; s += lenPx) pts.push({ x: a + dir * s, y: yy });
            if (d > 0) pts.push({ x: b, y: yy });
          });
        }
      }
      if (pts.length) blocks.push({ color: c, points: pts });
    });
    return blocks;
  }

  /* ---------- 3. write the Tajima DST file ---------- */
  function bit(n) { return 1 << n; }
  function encode(dx, dy, kind) {
    var b0 = 0, b1 = 0, b2 = 0, x = dx, y = -dy;        // DST counts y upward
    if (kind === "end") return [0, 0, 0xF3];
    if (kind === "color") return [0, 0, 0xC3];
    b2 = kind === "jump" ? 0x83 : 0x03;
    if (x > 40) { b2 |= bit(2); x -= 81; } if (x < -40) { b2 |= bit(3); x += 81; }
    if (x > 13) { b1 |= bit(2); x -= 27; } if (x < -13) { b1 |= bit(3); x += 27; }
    if (x > 4) { b0 |= bit(2); x -= 9; } if (x < -4) { b0 |= bit(3); x += 9; }
    if (x > 1) { b1 |= bit(0); x -= 3; } if (x < -1) { b1 |= bit(1); x += 3; }
    if (x > 0) { b0 |= bit(0); x -= 1; } if (x < 0) { b0 |= bit(1); x += 1; }
    if (y > 40) { b2 |= bit(5); y -= 81; } if (y < -40) { b2 |= bit(4); y += 81; }
    if (y > 13) { b1 |= bit(5); y -= 27; } if (y < -13) { b1 |= bit(4); y += 27; }
    if (y > 4) { b0 |= bit(5); y -= 9; } if (y < -4) { b0 |= bit(4); y += 9; }
    if (y > 1) { b1 |= bit(7); y -= 3; } if (y < -1) { b1 |= bit(6); y += 3; }
    if (y > 0) { b0 |= bit(7); y -= 1; } if (y < 0) { b0 |= bit(6); y += 1; }
    return [b0, b1, b2];
  }

  function toDST(canvas, mmPerPx, name) {
    var W = canvas.width, H = canvas.height;
    var px = canvas.getContext("2d").getImageData(0, 0, W, H).data, n = W * H;
    var centers = palette(px, n, W);
    if (!centers.length) throw new Error("The design is empty.");
    var L = label(px, n, centers);
    // sew the biggest areas first (usually the background shapes)
    var order = centers.map(function (c, i) { return i; }).sort(function (a, b) { return L.counts[b] - L.counts[a]; });
    var blocks = stitchPlan(L.lab, W, H, order, mmPerPx);

    var u = mmPerPx * 10;                // DST units are 0.1 mm
    var cx = W / 2, cy = H / 2;
    var rec = [], X = 0, Y = 0, minX = 0, maxX = 0, minY = 0, maxY = 0, stitches = 0, changes = 0;
    var colors = [];

    function move(tx, ty, kind) {
      var ax = Math.round((tx - cx) * u), ay = Math.round((ty - cy) * u);
      var dx = ax - X, dy = ay - Y, far = Math.max(Math.abs(dx), Math.abs(dy));
      var parts = Math.max(kind === "jump" ? 3 : 1, Math.ceil(far / 121));
      var px0 = X, py0 = Y;
      for (var i = 1; i <= parts; i++) {
        var nx = px0 + Math.round(dx * i / parts), ny = py0 + Math.round(dy * i / parts);
        rec.push(encode(nx - X, ny - Y, kind));
        X = nx; Y = ny;
        if (kind === "stitch") stitches++;
        minX = Math.min(minX, X); maxX = Math.max(maxX, X); minY = Math.min(minY, -Y); maxY = Math.max(maxY, -Y);
      }
    }

    blocks.forEach(function (b, bi) {
      if (bi > 0) { rec.push(encode(0, 0, "color")); changes++; }
      var c = centers[b.color];
      colors.push("#" + [c.r, c.g, c.b].map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join("").toUpperCase());
      b.points.forEach(function (p) {
        if (p.jump) {
          move(p.x, p.y, "jump");
          // tie-in: two tiny stitches so the thread locks
          move(p.x + 1, p.y, "stitch"); move(p.x, p.y, "stitch");
        } else move(p.x, p.y, "stitch");
      });
    });
    rec.push(encode(0, 0, "end"));

    var pad = function (v, len) { v = String(v); while (v.length < len) v = " " + v; return v; };
    var label16 = String(name || "DESIGN").toUpperCase().replace(/[^A-Z0-9 _-]/g, "").slice(0, 16);
    while (label16.length < 16) label16 += " ";
    var head = "LA:" + label16 + "\r" +
      "ST:" + pad(rec.length, 7) + "\r" +
      "CO:" + pad(changes, 3) + "\r" +
      "+X:" + pad(maxX, 5) + "\r" + "-X:" + pad(-minX, 5) + "\r" +
      "+Y:" + pad(maxY, 5) + "\r" + "-Y:" + pad(-minY, 5) + "\r" +
      "AX:+" + pad(0, 5) + "\r" + "AY:+" + pad(0, 5) + "\r" +
      "MX:+" + pad(0, 5) + "\r" + "MY:+" + pad(0, 5) + "\r" +
      "PD:******\r";
    var out = new Uint8Array(512 + rec.length * 3);
    out.fill(0x20, 0, 512);
    for (var i = 0; i < head.length; i++) out[i] = head.charCodeAt(i);
    out[head.length] = 0x1A;
    rec.forEach(function (r, j) { out[512 + j * 3] = r[0]; out[512 + j * 3 + 1] = r[1]; out[512 + j * 3 + 2] = r[2]; });

    return {
      blob: new Blob([out], { type: "application/octet-stream" }),
      colors: colors, stitches: stitches,
      widthMm: (maxX - minX) / 10, heightMm: (maxY - minY) / 10
    };
  }

  window.EEEmbroidery = { toDST: toDST };
})();
