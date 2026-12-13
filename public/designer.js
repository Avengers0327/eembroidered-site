/* ==========================================================
   EEDesigner: the Canva-style design editor.
   Used by the customer shop (order.html) and the staff mockup
   tool (mockup.html), so both work exactly the same way.

   var d = EEDesigner.create(previewEl, { shape: "tshirt", color: "#FFFFFF", panelParent: controlsEl });
   d.setShape("hoodie"); d.setColor("#1F2A44");
   d.hasContent(); d.getText(); d.getFiles(); d.getPlacement(); d.getSizeInches();
   d.exportBlob()                 -> PNG mockup (for orders)
   d.exportMockup("image/jpeg")   -> mockup picture
   d.exportArt(dpi)               -> { canvas, widthIn, heightIn } design only, see-through
   ========================================================== */
(function () {
  "use strict";

  var W = 600, H = 680, SCALE = 2;
  // the version stamp on this script, reused for the 3D viewer it loads later
  var VER = (function () { var c = document.currentScript; var m = c && /[?&]v=(\w+)/.exec(c.src); return m ? m[1] : ""; })();
  // items with a 3D model (the rest show the flat picture with a front/back flip)
  var THREE_D = ["tshirt", "hoodie", "hat", "tote", "towel"];
  // 3D only on computers likely to run it smoothly: a mouse or trackpad,
  // WebGL2, 4+ cores and 4+ GB memory. Add ?no3d=1 to any page to turn it off.
  var CAN_3D = (function () {
    try {
      if (/[?&]no3d=1/.test(location.search)) return false;
      if (!window.matchMedia || !matchMedia("(pointer: fine)").matches) return false;
      if ((navigator.hardwareConcurrency || 4) < 4) return false;
      if (navigator.deviceMemory && navigator.deviceMemory < 4) return false;
      var c = document.createElement("canvas");
      return !!c.getContext("webgl2");
    } catch (e) { return false; }
  })();
  var SEL = "#7D2AE8", GUIDE = "#FF3BD4", WARN = "#D93025";

  /* ---------- the products ----------
     Photos of blank white items. widthIn = how many inches the whole photo
     spans (used for real-world sizes and embroidery files). zones = where
     designs normally go, as fractions of the photo. */
  var SHAPES = {
    tshirt: { src: "/mockups/tshirt.webp", widthIn: 36, zones: [
      { label: "Left chest",   x: 0.575, y: 0.215, w: 0.115, h: 0.10, fill: 0.85 },
      { label: "Center chest", x: 0.35,  y: 0.21,  w: 0.30, h: 0.20, fill: 0.9 },
      { label: "Full front",   x: 0.31,  y: 0.21,  w: 0.38, h: 0.48, fill: 0.9 } ],
      back: { src: "/mockups/tshirt-back.webp", zones: [
        { label: "Upper back", x: 0.34, y: 0.12, w: 0.32, h: 0.09, fill: 0.9 },
        { label: "Full back",  x: 0.31, y: 0.15, w: 0.38, h: 0.50, fill: 0.9 } ] } },
    polo: { src: "/mockups/polo.webp", widthIn: 36, zones: [
      { label: "Left chest",  x: 0.58, y: 0.25, w: 0.115, h: 0.10, fill: 0.85 },
      { label: "Right chest", x: 0.305, y: 0.25, w: 0.115, h: 0.10, fill: 0.85 } ],
      back: { src: "/mockups/polo-back.webp", zones: [
        { label: "Upper back", x: 0.35, y: 0.14, w: 0.30, h: 0.09, fill: 0.9 },
        { label: "Full back",  x: 0.32, y: 0.18, w: 0.36, h: 0.42, fill: 0.9 } ] } },
    hoodie: { src: "/mockups/hoodie.webp", widthIn: 33, zones: [
      { label: "Left chest",   x: 0.58, y: 0.22, w: 0.125, h: 0.11, fill: 0.85 },
      { label: "Center chest", x: 0.32,  y: 0.22, w: 0.36, h: 0.36, fill: 0.9 } ],
      back: { src: "/mockups/hoodie-back.webp", zones: [
        { label: "Upper back", x: 0.34, y: 0.27, w: 0.32, h: 0.08, fill: 0.9 },
        { label: "Full back",  x: 0.30, y: 0.29, w: 0.40, h: 0.40, fill: 0.9 } ] } },
    hat: { src: "/mockups/hat.webp", widthIn: 9.5, zones: [
      { label: "Front", x: 0.30, y: 0.20, w: 0.40, h: 0.26, fill: 0.9 } ] },
    tote: { src: "/mockups/tote.webp", widthIn: 16.5, zones: [
      { label: "Center", x: 0.22, y: 0.42, w: 0.56, h: 0.44, fill: 0.9 } ],
      back: { src: "/mockups/tote.webp", zones: [
        { label: "Center", x: 0.22, y: 0.42, w: 0.56, h: 0.44, fill: 0.9 } ] } },
    // names are hand-glittered, so new words start in a script font with glitter
    stocking: { src: "/mockups/stocking.webp", widthIn: 12, defaults: { font: "Great Vibes", glitter: "silver" }, zones: [
      { label: "Cuff", x: 0.22, y: 0.095, w: 0.56, h: 0.14, fill: 0.85 },
      { label: "Down the stocking", x: 0.25, y: 0.34, w: 0.5, h: 0.40, fill: 0.85 } ] },
    towel: { src: "/mockups/towel.webp", widthIn: 30, zones: [
      { label: "Top center", x: 0.30, y: 0.18, w: 0.40, h: 0.28, fill: 0.9 },
      { label: "Woven band", x: 0.25, y: 0.64, w: 0.50, h: 0.085, fill: 0.85 } ] }
  };


  /* The inside of the hood (a different lining fabric on most hoodies) stays
     a neutral color instead of taking the chosen color. T-shirts and polos
     are one layer of the same fabric, so their insides do take the color.
     Outlines are in the photo's own pixels. */
  var INSIDE_COLOR = "#DCD8D0";
  var INSIDE = {
    "/mockups/hoodie.webp": { pts: [[322,29],[364,19],[427,16],[491,25],[520,48],[529,70],[491,102],[459,121],[427,140],[408,156],[383,137],[357,108],[335,70]] },
    // the stocking's fluffy white cuff stays white whatever color the stocking is
    "/mockups/stocking.webp": { pts: [[110,66],[690,66],[690,268],[110,268]], color: "#FBF9F5" }
  };
  function insideMask(src, img, w, h) {
    var pts = INSIDE[src] && INSIDE[src].pts;
    if (!pts || !img) return null;
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var g = c.getContext("2d"), sx = w / img.naturalWidth, sy = h / img.naturalHeight;
    g.filter = "blur(" + Math.max(0.6, 1.2 * sx).toFixed(1) + "px)";
    g.fillStyle = "#fff"; g.beginPath();
    pts.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](p[0] * sx, p[1] * sy); });
    g.closePath(); g.fill();
    return c;
  }
  /* Dye a white product photo: multiply keeps every fold and shadow. Used by
     the designer, the shop's product tiles and (for the mask) the 3D view. */
  function tintPhoto(img, hex, src, w, h) {
    w = w || img.naturalWidth; h = h || img.naturalHeight;
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var x = c.getContext("2d");
    x.filter = "contrast(1.18)"; x.drawImage(img, 0, 0, w, h); x.filter = "none";
    var plain = null, m = insideMask(src, img, w, h);
    if (m) { plain = document.createElement("canvas"); plain.width = w; plain.height = h; plain.getContext("2d").drawImage(c, 0, 0); }
    if (hex.toUpperCase() !== "#FFFFFF") {
      x.globalCompositeOperation = "multiply"; x.fillStyle = hex; x.fillRect(0, 0, w, h);
      if (isDark(hex)) { x.globalCompositeOperation = "screen"; x.globalAlpha = 0.10; x.drawImage(img, 0, 0, w, h); x.globalAlpha = 1; }
      x.globalCompositeOperation = "destination-in"; x.drawImage(img, 0, 0, w, h);
      x.globalCompositeOperation = "source-over";
    }
    if (m) {
      var p = plain.getContext("2d");
      p.globalCompositeOperation = "multiply"; p.fillStyle = INSIDE[src].color || INSIDE_COLOR; p.fillRect(0, 0, w, h);
      p.globalCompositeOperation = "destination-in"; p.drawImage(img, 0, 0, w, h);
      p.drawImage(m, 0, 0);
      p.globalCompositeOperation = "source-over";
      x.drawImage(plain, 0, 0);
    }
    return c;
  }

  /* ---------- glitter: a sparkly fill for hand-glittered names ---------- */
  var GLITTER = {
    silver:    { label: "Silver",    base: "#B9BDC4", flecks: ["#FFFFFF", "#6F7580", "#DDE1E8", "#9AA0AB"] },
    gold:      { label: "Gold",      base: "#C9A24B", flecks: ["#F6E3A1", "#8A6A24", "#E9C766", "#B98A2E"] },
    champagne: { label: "Champagne", base: "#CDB99A", flecks: ["#FFF6E0", "#9C8660", "#E8D3A9", "#C3C6CC"] },
    red:       { label: "Red",       base: "#B5122E", flecks: ["#FF6A80", "#6E0A1B", "#E33550", "#8F0E24"] },
    green:     { label: "Green",     base: "#1F7A46", flecks: ["#7BE0A4", "#0E4125", "#3DAA6E", "#175C35"] }
  };
  var glitterTiles = {};
  function glitterTile(key) {
    if (glitterTiles[key]) return glitterTiles[key];
    var g = GLITTER[key], c = document.createElement("canvas"), n = 160;
    c.width = c.height = n;
    var x = c.getContext("2d"), seed = 7 + key.length * 131;
    var rnd = function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    x.fillStyle = g.base; x.fillRect(0, 0, n, n);
    for (var i = 0; i < 1500; i++) {
      x.globalAlpha = 0.55 + rnd() * 0.45;
      x.fillStyle = g.flecks[Math.floor(rnd() * g.flecks.length)];
      var w = 1.5 + rnd() * 2.2, px = rnd() * n, py = rnd() * n;
      x.fillRect(px, py, w, w * (0.6 + rnd() * 0.8));
      // wrap, so the tile repeats without seams
      if (px > n - 4) x.fillRect(px - n, py, w, w);
      if (py > n - 4) x.fillRect(px, py - n, w, w);
    }
    x.globalAlpha = 1;
    for (var j = 0; j < 55; j++) {              // bright sparkle points
      x.fillStyle = "rgba(255,255,255," + (0.7 + rnd() * 0.3) + ")";
      x.beginPath(); x.arc(rnd() * n, rnd() * n, 0.9 + rnd() * 1.1, 0, 6.283); x.fill();
    }
    return (glitterTiles[key] = c);
  }
  function glitterSwatch(key) {
    var g = GLITTER[key];
    return "radial-gradient(circle at 30% 28%, " + g.flecks[0] + " 0 12%, " + g.base + " 40%, " + g.flecks[1] + " 100%)";
  }

  /* Fonts we host ourselves (public/fonts). To add one: put the .woff2 in
     public/fonts and add a line here; it then shows up in every font list.
     Example: { name: "Glitter Script", url: "/fonts/EE-Glitter-Script.woff2" } */
  var OWN_FONTS = [];

  /* ---------- fonts: Google Fonts that digitize well for embroidery ----------
     Kept: solid, even strokes and open letter shapes. Left out on purpose:
     hairline or very thin strokes, rough/distressed or marker edges, stencil
     cuts, outline/inline styles and pixel fonts, which don't sew cleanly. */
  var FONTS = [
    { name: "Montserrat", group: "Clean", axes: "ital,wght@0,400;0,700;1,400;1,700" },
    { name: "Oswald", group: "Clean", axes: "wght@400;700" },
    { name: "Poppins", group: "Clean", axes: "wght@400;700" },
    { name: "Raleway", group: "Clean", axes: "wght@400;700" },
    { name: "Lato", group: "Clean", axes: "wght@400;700" },
    { name: "Open Sans", group: "Clean", axes: "wght@400;700" },
    { name: "Roboto Condensed", group: "Clean", axes: "wght@400;700" },
    { name: "Barlow Condensed", group: "Clean", axes: "wght@400;700" },
    { name: "Bebas Neue", group: "Clean" },
    { name: "Anton", group: "Clean" },
    { name: "Archivo Black", group: "Clean" },
    { name: "League Gothic", group: "Clean" },
    { name: "Fjalla One", group: "Clean" },
    { name: "Russo One", group: "Clean" },
    { name: "Staatliches", group: "Clean" },
    { name: "Righteous", group: "Clean" },
    { name: "Fredoka", group: "Clean", axes: "wght@400;700" },
    { name: "Roboto Slab", group: "Classic", axes: "wght@400;700" },
    { name: "Merriweather", group: "Classic", axes: "ital,wght@0,400;0,700;1,400;1,700" },
    { name: "Lora", group: "Classic", axes: "ital,wght@0,400;0,700;1,400;1,700" },
    { name: "Cinzel", group: "Classic", axes: "wght@400;700" },
    { name: "Libre Baskerville", group: "Classic", axes: "ital,wght@0,400;0,700;1,400" },
    { name: "Alfa Slab One", group: "Classic" },
    { name: "Bevan", group: "Classic" },
    { name: "Dancing Script", group: "Script", axes: "wght@400;700" },
    { name: "Great Vibes", group: "Script" },
    { name: "Pacifico", group: "Script" },
    { name: "Satisfy", group: "Script" },
    { name: "Lobster", group: "Script" },
    { name: "Yellowtail", group: "Script" },
    { name: "Courgette", group: "Script" },
    { name: "Cookie", group: "Script" },
    { name: "Graduate", group: "Sporty" },
    { name: "Bangers", group: "Sporty" },
    { name: "Bungee", group: "Sporty" },
    { name: "Racing Sans One", group: "Sporty" },
    { name: "Luckiest Guy", group: "Sporty" },
    { name: "Chango", group: "Sporty" },
    { name: "Fugaz One", group: "Sporty" },
    { name: "Paytone One", group: "Sporty" },
    { name: "Squada One", group: "Sporty" },
    { name: "Orbitron", group: "Sporty", axes: "wght@400;700" },
    { name: "Audiowide", group: "Sporty" },
    { name: "Caveat", group: "Handwriting", axes: "wght@400;700" },
    { name: "Patrick Hand", group: "Handwriting" },
    { name: "Bubblegum Sans", group: "Handwriting" }
  ];
  var customFonts = [];

  // A few common thread colors for one-tap picking.
  var THREADS = ["#FFFFFF", "#25282A", "#1F2A44", "#D50032", "#FFB81C", "#1D4F91", "#213D30", "#97999B", "#C5A572", "#E31C79"];

  /* ---------- styles ---------- */
  var CSS =
    ".eed-stage{position:relative;background:#fff;border-radius:18px;box-shadow:0 10px 30px rgba(28,43,58,.08);padding:10px;user-select:none;-webkit-user-select:none}" +
    ".eed-stage canvas{width:100%;height:auto;display:block;border-radius:12px;touch-action:pan-y}" +
    ".eed-stage.drop{outline:4px dashed #C1613D;outline-offset:-4px}" +
    ".eed-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:2px 4px 8px}" +
    ".eed-top .eed-mini{font-family:'Inter',sans-serif;font-size:.9rem;font-weight:600;border:1.5px solid #D9CFBD;background:#fff;color:#1C2B3A;border-radius:999px;padding:6px 14px;cursor:pointer}" +
    ".eed-top .eed-mini:disabled{opacity:.35;cursor:default}" +
    ".eed-sides{display:flex;border:1.5px solid #D9CFBD;border-radius:999px;overflow:hidden;font-family:'Inter',sans-serif}" +
    ".eed-sides button{border:none;background:#fff;color:#1C2B3A;font-weight:600;font-size:.9rem;padding:6px 14px;cursor:pointer}" +
    ".eed-sides button.on{background:#1C2B3A;color:#fff}" +
    ".eed-sides[hidden]{display:none}" +
    ".eed-stage canvas{transition:opacity .12s ease}" +
    ".eed-stage canvas.flip-out{opacity:0}" +
    ".eed-stage canvas.flip-in{opacity:0;transition:none}" +
    ".eed-3dbtn{font-family:'Inter',sans-serif;font-size:.9rem;font-weight:700;border:none;background:#C1613D;color:#fff;border-radius:999px;padding:7px 14px;cursor:pointer}" +
    ".eed-3dbtn:hover{background:#A64F31}" +
    ".eed-3dbtn[hidden]{display:none}" +
    ".eed-3d{position:absolute;z-index:6;border-radius:12px;overflow:hidden;background:radial-gradient(ellipse at 50% 45%,#FBF9F5 0%,#E4DDD0 100%);cursor:grab}" +
    ".eed-3d:active{cursor:grabbing}" +
    ".eed-3d canvas{display:block;width:100%!important;height:100%!important;border-radius:0}" +
    ".eed-3dbar{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);display:flex;gap:6px;background:rgba(28,43,58,.88);padding:5px;border-radius:999px;font-family:'Inter',sans-serif}" +
    ".eed-3dbar button{border:none;background:none;color:#fff;font-weight:600;font-size:.9rem;padding:7px 13px;border-radius:999px;cursor:pointer;white-space:nowrap}" +
    ".eed-3dbar button:hover{background:rgba(255,255,255,.16)}" +
    ".eed-3dbar button.done{background:#C1613D}" +
    ".eed-3dmsg{position:absolute;top:12px;left:0;right:0;text-align:center;font:600 .9rem 'Inter',sans-serif;color:#57534A;pointer-events:none}" +
    ".eed-size{font-size:.88rem;color:#57534A;font-family:'Inter',sans-serif}" +
    ".eed-tip{text-align:center;color:#57534A;font-size:.95rem;margin:10px 4px 4px;font-family:'Inter',sans-serif}" +
    ".eed-tip.warn{color:" + WARN + ";font-weight:600}" +
    ".eed-float{position:absolute;display:none;gap:2px;background:#1C2B3A;border-radius:12px;padding:4px;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:5;transform:translateX(-50%);white-space:nowrap}" +
    ".eed-float.show{display:flex}" +
    ".eed-float button{background:none;border:none;color:#fff;font-size:1rem;padding:8px 10px;border-radius:8px;cursor:pointer;font-family:'Inter',sans-serif;line-height:1}" +
    ".eed-float button:hover{background:rgba(255,255,255,.15)}" +
    ".eed-float .sz{color:#C9C2B2;font-size:.82rem;padding:8px 8px 8px 4px;align-self:center}" +
    ".eed-panel{display:flex;flex-direction:column;gap:14px;font-family:'Inter',sans-serif}" +
    ".eed-box{background:#fff;border-radius:16px;box-shadow:0 10px 30px rgba(28,43,58,.08);padding:18px}" +
    ".eed-box h4{font-family:'Inter',sans-serif;font-size:1.02rem;margin:0 0 12px;color:#1C2B3A}" +
    ".eed-btn{font-family:'Inter',sans-serif;font-size:1rem;font-weight:700;border-radius:12px;border:2px solid #1C2B3A;background:#fff;color:#1C2B3A;padding:12px;cursor:pointer;min-height:50px;line-height:1.2}" +
    ".eed-btn:hover{background:#F1E9DA}" +
    ".eed-btn.primary{background:#C1613D;border-color:#C1613D;color:#fff}" +
    ".eed-btn.primary:hover{background:#A64F31}" +
    ".eed-btn.on{background:#1C2B3A;color:#fff}" +
    ".eed-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px}" +
    ".eed-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    ".eed-sub{color:#7A7365;font-size:.9rem;margin:10px 0 0}" +
    ".eed-msg{color:" + WARN + ";font-weight:600;min-height:1.2em;margin-top:8px;font-size:.92rem}" +
    ".eed-field{margin-bottom:14px}" +
    ".eed-field:last-child{margin-bottom:0}" +
    ".eed-field>label{display:block;font-weight:600;font-size:.9rem;color:#1C2B3A;margin-bottom:6px}" +
    ".eed-field textarea,.eed-field select,.eed-field input[type=text]{width:100%;font-family:'Inter',sans-serif;font-size:1rem;padding:10px 12px;border:2px solid #D9CFBD;border-radius:10px;background:#fff;color:#2A2620}" +
    ".eed-field textarea{min-height:64px;resize:vertical}" +
    ".eed-field select{font-size:1.05rem}" +
    ".eed-seg{display:flex;border:2px solid #D9CFBD;border-radius:10px;overflow:hidden}" +
    ".eed-seg button{flex:1;background:#fff;border:none;padding:10px 6px;font-size:1rem;cursor:pointer;color:#1C2B3A;font-family:Georgia,serif}" +
    ".eed-seg button+button{border-left:2px solid #D9CFBD}" +
    ".eed-seg button svg{display:block;margin:0 auto}" +
    ".eed-seg button.on{background:#1C2B3A;color:#fff}" +
    ".eed-range{display:flex;align-items:center;gap:10px}" +
    ".eed-range input{flex:1;accent-color:#C1613D}" +
    ".eed-range span{min-width:44px;text-align:right;font-size:.88rem;color:#57534A}" +
    ".eed-colors{display:flex;flex-wrap:wrap;gap:8px;align-items:center}" +
    ".eed-dot{width:32px;height:32px;border-radius:50%;border:2px solid #D9CFBD;cursor:pointer;padding:0}" +
    ".eed-dot.on{box-shadow:0 0 0 2px #fff,0 0 0 4px #C1613D}" +
    ".eed-pick{position:relative;width:32px;height:32px;border-radius:50%;overflow:hidden;border:2px dashed #B5AC9B;cursor:pointer}" +
    ".eed-pick input{position:absolute;inset:-8px;width:56px;height:56px;border:none;padding:0;cursor:pointer}" +
    ".eed-glit{display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap}.eed-glit span{font-size:.85rem;font-weight:600;color:#57534A;margin-right:2px}" +
    ".eed-hex{width:92px!important;font-family:monospace!important;font-size:.92rem!important;padding:6px 8px!important}" +
    ".eed-field select optgroup{font-size:.72rem;font-weight:700;font-style:normal;text-transform:uppercase;letter-spacing:.08em;color:#9A948A;background:#F3F0EA}" +
    ".eed-field select option{font-size:1rem;font-weight:400;color:#2A2620;background:#fff;padding-left:14px}" +
    ".eed-adv{margin-top:6px;border-top:1px solid rgba(42,38,32,.12);padding-top:10px}" +
    ".eed-adv summary{cursor:pointer;font-weight:600;color:#57534A;font-size:.9rem}" +
    ".eed-adv .eed-field{margin-top:12px}" +
    ".eed-inline{display:flex;gap:8px}" +
    ".eed-inline input{flex:1}" +
    ".eed-hint{color:#57534A;font-size:.95rem;margin:0}" +
    // the text toolbar above the preview (like Canva's)
    ".eed-tbar{contain:inline-size;box-sizing:border-box;width:100%;display:flex;align-items:center;gap:2px;min-height:46px;padding:4px 6px;margin:0 0 8px;background:#fff;border:1.5px solid #E4DDD0;border-radius:12px;overflow-x:auto;scrollbar-width:thin;font-family:'Inter',sans-serif}" +
    ".eed-tbar button{flex:none;background:none;border:none;border-radius:8px;min-width:34px;height:34px;padding:0 8px;font-size:1rem;color:#1C2B3A;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px;font-family:'Inter',sans-serif;font-weight:600}" +
    ".eed-tbar button:hover{background:#F1E9DA}" +
    ".eed-tbar button.on{background:#F6E1D7;color:#A64F31}" +
    ".eed-tbar select{flex:none;width:150px;height:34px;border:1.5px solid #D9CFBD;border-radius:8px;padding:0 6px;font-size:.95rem;background:#fff;color:#1C2B3A}" +
    ".eed-tbar select optgroup{font-size:.72rem;font-weight:700;font-style:normal;text-transform:uppercase;letter-spacing:.08em;color:#9A948A;background:#F3F0EA}" +
    ".eed-tbar select option{font-size:1rem;font-weight:400;color:#2A2620;background:#fff}" +
    ".eed-tb-size{flex:none;display:flex;align-items:center;border:1.5px solid #D9CFBD;border-radius:8px;height:34px;margin:0 2px}" +
    ".eed-tb-size button{min-width:28px!important;height:30px!important;padding:0!important;font-size:1.1rem!important}" +
    ".eed-tb-size input{width:38px;border:none;text-align:center;font:600 .95rem 'Inter',sans-serif;color:#1C2B3A;background:none;-moz-appearance:textfield;appearance:textfield;padding:0}" +
    ".eed-tb-size input::-webkit-inner-spin-button,.eed-tb-size input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}" +
    ".eed-tb-sep{flex:none;width:1px;height:22px;background:#E4DDD0;margin:0 4px}" +
    ".eed-tb-color{flex-direction:column;gap:1px!important}" +
    ".eed-tb-color b{font-family:Georgia,serif;font-size:1.05rem;line-height:1}" +
    ".eed-tb-color i{display:block;width:20px;height:4px;border-radius:2px;border:1px solid rgba(0,0,0,.15)}" +
    ".eed-tb-hint{color:#8A8375;font-size:.92rem;padding:0 6px;white-space:nowrap}" +
    ".eed-pop{position:absolute;z-index:8;background:#fff;border-radius:12px;box-shadow:0 12px 32px rgba(28,43,58,.22);padding:14px 16px;width:300px;max-width:calc(100% - 20px);font-family:'Inter',sans-serif}" +
    ".eed-pop[hidden]{display:none}" +
    ".eed-pop h5{margin:0 0 10px;font-size:.95rem;color:#1C2B3A}" +
    ".eed-inline-edit{position:absolute;z-index:4;margin:0;border:none;outline:none;background:transparent;resize:none;overflow:hidden;white-space:pre;box-sizing:border-box;" +
      "box-shadow:0 0 0 1.5px " + SEL + ";border-radius:2px;transform-origin:50% 50%;user-select:text;-webkit-user-select:text;caret-color:" + SEL + "}" +
    ".eed-inline-edit::selection{background:rgba(125,42,232,.28)}";

  OWN_FONTS.forEach(function (f) { FONTS.push({ name: f.name, group: "Specialty", own: true }); });
  function injectCss() {
    if (document.getElementById("eed-css")) return;
    var s = document.createElement("style");
    s.id = "eed-css";
    s.textContent = CSS + OWN_FONTS.map(function (f) {
      return "@font-face{font-family:\"" + f.name + "\";src:url(" + f.url + ") format(\"woff2\");font-display:swap}";
    }).join("");
    document.head.appendChild(s);
    // the font library
    var fam = FONTS.filter(function (f) { return !f.own; }).map(function (f) { return "family=" + f.name.replace(/ /g, "+") + (f.axes ? ":" + f.axes : ""); }).join("&");
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?" + fam + "&display=swap";
    document.head.appendChild(link);
  }

  /* ---------- small helpers ---------- */
  function isDark(hex) {
    var n = parseInt(String(hex).replace("#", ""), 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 130;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cleanHex(v) {
    v = String(v || "").trim();
    if (!/^#/.test(v)) v = "#" + v;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null;
  }
  function layerCanvas() {
    var c = document.createElement("canvas");
    c.width = W * SCALE; c.height = H * SCALE;
    var x = c.getContext("2d");
    x.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    return { c: c, x: x };
  }

  var photos = {};
  function loadPhoto(src, done) {
    var p = photos[src];
    if (!p) {
      p = photos[src] = { img: new Image(), ready: false, waiting: [] };
      p.img.onload = function () { p.ready = true; p.waiting.forEach(function (f) { f(); }); p.waiting = []; };
      p.img.src = src;
    }
    if (p.ready) done(); else p.waiting.push(done);
  }

var ALIGN_ICONS = { left: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="4" x2="16" y2="4"/><line x1="3" y1="8" x2="11" y2="8"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="16" x2="9" y2="16"/></svg>', center: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="4" x2="17" y2="4"/><line x1="6" y1="8" x2="14" y2="8"/><line x1="3" y1="12" x2="17" y2="12"/><line x1="7" y1="16" x2="13" y2="16"/></svg>', right: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="4" x2="17" y2="4"/><line x1="8" y1="8" x2="17" y2="8"/><line x1="3" y1="12" x2="17" y2="12"/><line x1="10" y1="16" x2="17" y2="16"/></svg>' };
  var nextId = 1;

  /* =============================================================== */
  function create(root, opts) {
    injectCss();
    opts = opts || {};
    var shapeName = SHAPES[opts.shape] ? opts.shape : "tshirt";
    var color = opts.color || "#FFFFFF";
    var layers = [];
    var imgs = {};                 // image layer id -> { img, file, knocked }
    var selected = null;
    var zoneIdx = 0, zoneChosen = false;
    var side = "front", other = { layers: [], zoneIdx: 0, zoneChosen: false }; // "other" = the side not on screen
    var history = [], hIndex = -1;
    var lastFont = FONTS[0].name, lastColor = null, lastGlitter = "";
    function applyShapeDefaults(name) {
      var d = SHAPES[name] && SHAPES[name].defaults;
      lastGlitter = d && d.glitter || "";
      if (d) { lastFont = d.font || lastFont; lastColor = d.glitter ? GLITTER[d.glitter].base : lastColor; }
      else if (lastGlitter === "") { /* keep the user's last plain font and color */ }
    }
    applyShapeDefaults(shapeName);

    /* ---------- build the preview ---------- */
    root.innerHTML = "";
    var stage = el("div", "eed-stage");
    var top = el("div", "eed-top");
    var undoBtn = el("button", "eed-mini", "↶ Undo"), redoBtn = el("button", "eed-mini", "↷ Redo");
    undoBtn.type = redoBtn.type = "button";
    var sizeNote = el("span", "eed-size");
    var tl = el("div"); tl.style.display = "flex"; tl.style.gap = "6px";
    tl.appendChild(undoBtn); tl.appendChild(redoBtn);
    var sidesEl = el("div", "eed-sides");
    sidesEl.innerHTML = '<button type="button" data-side="front" class="on">Front</button><button type="button" data-side="back">Back</button>';
    var btn3d = el("button", "eed-3dbtn", "🔄 3D view");
    btn3d.type = "button"; btn3d.hidden = true;
    btn3d.title = "Spin the item around to see it from every side";
    top.appendChild(tl); top.appendChild(sidesEl); top.appendChild(btn3d); top.appendChild(sizeNote);
    var canvas = el("canvas");
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    canvas.setAttribute("aria-label", "Design preview");
    var ctx = canvas.getContext("2d");
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    var floatBar = el("div", "eed-float");
    floatBar.innerHTML =
      '<button type="button" data-a="dup" title="Duplicate">⧉</button>' +
      '<button type="button" data-a="up" title="Bring forward">⬆</button>' +
      '<button type="button" data-a="down" title="Send backward">⬇</button>' +
      '<button type="button" data-a="del" title="Delete">🗑</button>' +
      '<span class="sz"></span>';
    var tip = el("p", "eed-tip", "Tap something to select it. Drag to move, pull a corner to resize, spin the round handle to rotate.");
    var tbar = el("div", "eed-tbar");
    tbar.setAttribute("role", "toolbar"); tbar.setAttribute("aria-label", "Edit the selected words or picture");
    var pop = el("div", "eed-pop"); pop.hidden = true;
    var editor = el("textarea", "eed-inline-edit"); editor.hidden = true;
    editor.setAttribute("aria-label", "Type your words"); editor.spellcheck = false;
    stage.appendChild(top); stage.appendChild(tbar); stage.appendChild(canvas); stage.appendChild(floatBar); stage.appendChild(tip);
    stage.appendChild(pop); stage.appendChild(editor);
    var editing = null, popKind = null;

    var tinted = layerCanvas(), tintedKey = "";
    var art = layerCanvas(), worn = layerCanvas();

    /* ---------- build the controls ---------- */
    var panel = el("div", "eed-panel");

    var boxAdd = el("div", "eed-box");
    boxAdd.innerHTML = '<h4>Add to your design</h4><div class="eed-two">' +
      '<button type="button" class="eed-btn primary" data-add="img">📁 Logo or picture</button>' +
      '<button type="button" class="eed-btn primary" data-add="text"><span style="font-family:Georgia,serif;font-weight:700;font-size:1.15em">T</span>&nbsp; Words</button></div>' +
      '<p class="eed-sub">Or drag a picture from your computer onto the preview.</p><div class="eed-msg"></div>';
    var picker = el("input"); picker.type = "file"; picker.accept = "image/*"; picker.hidden = true;
    boxAdd.appendChild(picker);
    var addMsg = boxAdd.querySelector(".eed-msg");

    var boxPlace = el("div", "eed-box");
    boxPlace.innerHTML = '<h4>Where should it go?</h4><div class="eed-row" data-zones></div>';
    var zonesRow = boxPlace.querySelector("[data-zones]");

    var boxEdit = el("div", "eed-box");

    panel.appendChild(boxAdd); panel.appendChild(boxPlace); panel.appendChild(boxEdit);
    root.appendChild(stage);
    if (opts.panelParent) { opts.panelParent.innerHTML = ""; opts.panelParent.appendChild(panel); }
    else root.appendChild(panel);

    /* ---------- geometry ---------- */
    function item() { return SHAPES[shapeName]; }
    // the face on screen: the front, or the back photo + back zones
    function faceOf(sd) { var s = SHAPES[shapeName]; return sd === "back" && s.back ? { src: s.back.src, zones: s.back.zones, widthIn: s.widthIn } : s; }
    function shape() { return faceOf(side); }
    function photo() { var p = photos[shape().src]; return p && p.ready ? p.img : null; }
    function frame() {
      var img = photo(), pad = 26;
      var iw = img ? img.naturalWidth : 1, ih = img ? img.naturalHeight : 1;
      var k = Math.min((W - pad * 2) / iw, (H - pad * 2) / ih);
      return { x: (W - iw * k) / 2, y: (H - ih * k) / 2, w: iw * k, h: ih * k };
    }
    function zoneBox(z) {
      var f = frame();
      return { x: f.x + z.x * f.w, y: f.y + z.y * f.h, w: z.w * f.w, h: z.h * f.h };
    }
    function zone() { return shape().zones[Math.min(zoneIdx, shape().zones.length - 1)]; }
    function pxPerInch() { return frame().w / shape().widthIn; }

    function fontString(l) {
      return (l.italic ? "italic " : "") + (l.bold ? "700 " : "400 ") + l.size + "px \"" + l.font + "\", Georgia, serif";
    }
    function measureLine(c, l, s) {
      if (!l.spacing) return c.measureText(s).width;
      var w = 0;
      for (var i = 0; i < s.length; i++) w += c.measureText(s[i]).width + (i < s.length - 1 ? l.spacing : 0);
      return w;
    }
    function textInfo(l) {
      ctx.save();
      ctx.font = fontString(l);
      var lines = String(l.upper ? String(l.text).toUpperCase() : l.text).split("\n");
      var widths = lines.map(function (s) { return measureLine(ctx, l, s); });
      ctx.restore();
      var lh = l.size * l.lineHeight;
      var w = Math.max.apply(null, widths.concat([l.size * 0.3])) + l.strokeW * 2;
      return { lines: lines, widths: widths, lh: lh, w: w, h: lh * lines.length + l.strokeW * 2 };
    }
    function size(l) {
      if (l.type === "img") return { w: l.w, h: l.w / l.aspect };
      var t = textInfo(l);
      return { w: t.w, h: t.h };
    }
    // a point in the layer's own (unrotated) space -> canvas
    function toCanvas(l, x, y) {
      var c = Math.cos(l.rot), s = Math.sin(l.rot);
      return { x: l.cx + x * c - y * s, y: l.cy + x * s + y * c };
    }
    function toLocal(l, p) {
      var dx = p.x - l.cx, dy = p.y - l.cy, c = Math.cos(-l.rot), s = Math.sin(-l.rot);
      return { x: dx * c - dy * s, y: dx * s + dy * c };
    }
    function bounds(l) {
      var sz = size(l), pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return toCanvas(l, q[0] * sz.w / 2, q[1] * sz.h / 2); });
      var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
      return { x: Math.min.apply(null, xs), y: Math.min.apply(null, ys), x2: Math.max.apply(null, xs), y2: Math.max.apply(null, ys) };
    }
    function groupBounds() {
      if (!layers.length) return null;
      var b = layers.map(bounds);
      return {
        x: Math.min.apply(null, b.map(function (q) { return q.x; })), y: Math.min.apply(null, b.map(function (q) { return q.y; })),
        x2: Math.max.apply(null, b.map(function (q) { return q.x2; })), y2: Math.max.apply(null, b.map(function (q) { return q.y2; }))
      };
    }
    // canvas units per CSS pixel, so handles stay finger-sized at any width
    function unit() { var r = canvas.getBoundingClientRect(); return r.width ? W / r.width : 1; }

    /* ---------- drawing the item ---------- */
    function paintTinted() {
      var key = shape().src + color;
      if (tintedKey === key) return;
      var img = photo(), f = frame(), x = tinted.x;
      x.globalCompositeOperation = "source-over";
      x.clearRect(0, 0, W, H);
      if (!img) return;
      x.drawImage(tintPhoto(img, color, shape().src, Math.round(f.w), Math.round(f.h)), f.x, f.y, f.w, f.h);
      tintedKey = key;
    }

    function imageSource(l) {
      var rec = imgs[l.id];
      if (!rec) return null;
      if (!l.knock) return rec.img;
      if (!rec.knocked) { // make white (or near-white) background see-through
        var c = document.createElement("canvas");
        c.width = rec.img.naturalWidth; c.height = rec.img.naturalHeight;
        var x = c.getContext("2d");
        x.drawImage(rec.img, 0, 0);
        var d = x.getImageData(0, 0, c.width, c.height), p = d.data;
        for (var i = 0; i < p.length; i += 4) {
          var m = Math.min(p[i], p[i + 1], p[i + 2]);
          if (m > 238) p[i + 3] = 0;
          else if (m > 210) p[i + 3] = Math.round(p[i + 3] * (238 - m) / 28);
        }
        x.putImageData(d, 0, 0);
        rec.knocked = c;
      }
      return rec.knocked;
    }

    // draw one layer onto any context, in canvas units
    function paintLayer(c, l) {
      c.save();
      c.translate(l.cx, l.cy);
      c.rotate(l.rot);
      if (l.opacity != null && l.opacity < 1) c.globalAlpha *= l.opacity;
      if (l.type === "img") {
        var src = imageSource(l), h = l.w / l.aspect;
        if (src) {
          if (l.flip) c.scale(-1, 1);
          c.drawImage(src, -l.w / 2, -h / 2, l.w, h);
        }
      } else {
        var t = textInfo(l);
        c.font = fontString(l);
        c.textBaseline = "middle";
        c.textAlign = "left";
        c.lineJoin = "round";
        var inner = t.w - l.strokeW * 2;
        t.lines.forEach(function (s, i) {
          var y = -t.h / 2 + l.strokeW + t.lh * (i + 0.5);
          var x = l.align === "left" ? -inner / 2 : l.align === "right" ? inner / 2 - t.widths[i] : -t.widths[i] / 2;
          var draw = function (fn) {
            if (!l.spacing) { c[fn](s, x, y); return; }
            var cx = x;
            for (var k = 0; k < s.length; k++) { c[fn](s[k], cx, y); cx += c.measureText(s[k]).width + l.spacing; }
          };
          if (l.strokeW > 0) { c.strokeStyle = l.stroke; c.lineWidth = l.strokeW * 2; draw("strokeText"); }
          if (l.glitter && GLITTER[l.glitter]) {
            c.save();
            c.shadowColor = "rgba(0,0,0,0.38)"; c.shadowBlur = Math.max(1.5, l.size * 0.035); c.shadowOffsetY = Math.max(1, l.size * 0.012);
            c.fillStyle = c.createPattern(glitterTile(l.glitter), "repeat");
            draw("fillText");
            c.restore();
            c.save();
            c.strokeStyle = "rgba(40,28,10,0.28)"; c.lineWidth = Math.max(0.8, l.size * 0.008);
            draw("strokeText");
            c.restore();
          } else {
            c.fillStyle = l.color;
            draw("fillText");
          }
          if (l.underline || l.strike) {
            var th = Math.max(1, l.size * 0.06), lw = t.widths[i];
            if (l.underline) c.fillRect(x, y + l.size * 0.4 - th / 2, lw, th);
            if (l.strike) c.fillRect(x, y + l.size * 0.05 - th / 2, lw, th);
          }
        });
      }
      c.restore();
    }

    function drawDesign() {
      var img = photo(), f = frame();
      if (!img || !layers.length) return;
      var a = art.x, w = worn.x;
      a.clearRect(0, 0, W, H);
      layers.forEach(function (l) { if (l !== editing) paintLayer(a, l); }); // words being typed show in the editor instead
      w.globalCompositeOperation = "source-over";
      w.clearRect(0, 0, W, H);
      w.save(); w.setTransform(1, 0, 0, 1, 0, 0); w.drawImage(art.c, 0, 0); w.restore();
      w.globalCompositeOperation = "multiply";       // fabric folds show through the design
      w.filter = "contrast(1.35)";
      w.drawImage(img, f.x, f.y, f.w, f.h);
      w.filter = "none";
      w.globalCompositeOperation = "destination-in"; // keep only the design...
      w.save(); w.setTransform(1, 0, 0, 1, 0, 0); w.drawImage(art.c, 0, 0); w.restore();
      w.drawImage(img, f.x, f.y, f.w, f.h);          // ...and only where the item is
      w.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.38)"; ctx.shadowBlur = 2.5 * SCALE; ctx.shadowOffsetY = 1 * SCALE;
      ctx.globalAlpha = 0.97;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(worn.c, 0, 0);
      ctx.restore();
    }

    var guides = { v: false, h: false };

    function outsideZone() {
      var g = groupBounds();
      if (!g || !photo()) return false;
      var z = zoneBox(zone()), tol = 3;
      return g.x < z.x - tol || g.y < z.y - tol || g.x2 > z.x + z.w + tol || g.y2 > z.y + z.h + tol;
    }

    function draw(forExport) {
      ctx.clearRect(0, 0, W, H);
      var bg = ctx.createRadialGradient(W / 2, H * 0.45, 60, W / 2, H * 0.45, H * 0.75);
      bg.addColorStop(0, "#FBF9F5"); bg.addColorStop(1, "#E4DDD0");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      var img = photo();
      if (!img) {
        ctx.fillStyle = "#7A7365"; ctx.font = "600 20px Inter, Arial, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("Loading picture…", W / 2, H / 2);
      } else {
        paintTinted();
        ctx.save();
        ctx.shadowColor = "rgba(28,43,58,0.28)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8 * SCALE;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(tinted.c, 0, 0);
        ctx.restore();
      }
      drawDesign();

      var warn = outsideZone();
      if (!forExport && img) {
        var u = unit(), z = zoneBox(zone());
        ctx.save();
        ctx.setLineDash([7 * u, 6 * u]);
        ctx.lineWidth = 1.5 * u;
        ctx.strokeStyle = warn ? WARN : (isDark(color) ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.32)");
        ctx.strokeRect(z.x, z.y, z.w, z.h);
        ctx.restore();
        if (guides.v || guides.h) {
          ctx.save();
          ctx.strokeStyle = GUIDE; ctx.lineWidth = 1.2 * u;
          ctx.beginPath();
          if (guides.v) { ctx.moveTo(z.x + z.w / 2, z.y - 30); ctx.lineTo(z.x + z.w / 2, z.y + z.h + 30); }
          if (guides.h) { ctx.moveTo(z.x - 30, z.y + z.h / 2); ctx.lineTo(z.x + z.w + 30, z.y + z.h / 2); }
          ctx.stroke();
          ctx.restore();
        }
        if (selected) drawSelection(selected);
      }
      tip.className = "eed-tip" + (warn && !forExport ? " warn" : "");
      tip.textContent = warn
        ? "Part of your design is outside the dotted stitch area. Move it in or make it smaller."
        : (layers.length ? "Tap something to select it. Drag to move, pull a corner to resize, spin the round handle to rotate." : "Add a logo or some words to get started.");
      paintTop();
      if (!forExport) { placeFloat(); syncTbar(); if (editing) styleEditor(); }
      if (root._onchange) root._onchange();
      if (v3d && !forExport) refresh3d();
    }

    function handlePoints(l) {
      var sz = size(l), u = unit(), pad = 4 * u;
      var hw = sz.w / 2 + pad, hh = sz.h / 2 + pad;
      return {
        corners: [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(function (q) { return toCanvas(l, q[0], q[1]); }),
        rot: toCanvas(l, 0, hh + 26 * u),
        hw: hw, hh: hh
      };
    }

    function drawSelection(l) {
      var hp = handlePoints(l), u = unit();
      ctx.save();
      ctx.strokeStyle = SEL; ctx.lineWidth = 2 * u;
      ctx.beginPath();
      hp.corners.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.lineWidth = 1.5 * u; ctx.strokeStyle = "#B5B5B5";
      hp.corners.forEach(function (p) { ctx.beginPath(); ctx.arc(p.x, p.y, 6.5 * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
      // rotate handle
      ctx.beginPath(); ctx.arc(hp.rot.x, hp.rot.y, 11 * u, 0, Math.PI * 2);
      ctx.fillStyle = "#fff"; ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "#1C2B3A"; ctx.lineWidth = 1.6 * u;
      ctx.beginPath(); ctx.arc(hp.rot.x, hp.rot.y, 5 * u, -Math.PI * 0.2, Math.PI * 1.35); ctx.stroke();
      ctx.restore();
    }

    function inches(px) { return (px / pxPerInch()).toFixed(1); }

    function paintTop() {
      undoBtn.disabled = hIndex <= 0;
      redoBtn.disabled = hIndex >= history.length - 1;
      var g = groupBounds();
      sizeNote.textContent = g && photo() ? "Design: " + inches(g.x2 - g.x) + " × " + inches(g.y2 - g.y) + " in" : "";
      Array.prototype.forEach.call(zonesRow.children, function (b, i) { b.classList.toggle("on", zoneChosen && i === zoneIdx); });
    }

    function placeFloat() {
      if (!selected || drag || editing) { floatBar.classList.remove("show"); return; }
      var b = bounds(selected), u = unit();
      var cRect = canvas.getBoundingClientRect(), sRect = stage.getBoundingClientRect();
      var ox = cRect.left - sRect.left, oy = cRect.top - sRect.top;
      var x = ox + ((b.x + b.x2) / 2) / u;
      var yTop = oy + b.y / u - 54, yBot = oy + b.y2 / u + 46;
      floatBar.style.left = Math.max(90, Math.min(sRect.width - 90, x)) + "px";
      floatBar.style.top = (yTop > 6 ? yTop : yBot) + "px";
      floatBar.querySelector(".sz").textContent = inches(b.x2 - b.x) + "″ wide";
      floatBar.classList.add("show");
    }

    /* ---------- history (undo / redo) ---------- */
    function snapshot() {
      return JSON.stringify({ layers: layers, sel: selected ? selected.id : null, zone: zoneIdx, chosen: zoneChosen, side: side, other: other });
    }
    function commit() {
      var s = snapshot();
      if (history[hIndex] === s) return;
      history = history.slice(0, hIndex + 1);
      history.push(s);
      if (history.length > 80) history.shift();
      hIndex = history.length - 1;
      paintTop();
    }
    var commitTimer;
    function commitSoon() { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 450); }
    function restore(s) {
      if (editing) editor.blur();
      var o = JSON.parse(s);
      layers = o.layers;
      zoneIdx = o.zone; zoneChosen = o.chosen;
      if (o.other) other = o.other;
      if (o.side && o.side !== side) { side = o.side; paintSides(); paintZones(); }
      selected = layers.filter(function (l) { return l.id === o.sel; })[0] || null;
      paintEdit(); draw();
    }
    undoBtn.addEventListener("click", function () { if (hIndex > 0) { hIndex--; restore(history[hIndex]); } });
    redoBtn.addEventListener("click", function () { if (hIndex < history.length - 1) { hIndex++; restore(history[hIndex]); } });

    /* ---------- adding things ---------- */
    function zoneCenter() { var z = zoneBox(zone()); return { x: z.x + z.w / 2, y: z.y + z.h / 2, z: z }; }

    function addImage(file) {
      addMsg.textContent = "";
      if (!file) return;
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var c = zoneCenter(), aspect = img.naturalWidth / img.naturalHeight;
        var w = Math.min(c.z.w * 0.75, c.z.h * 0.75 * aspect);
        var l = { id: nextId++, type: "img", aspect: aspect, w: w, cx: c.x, cy: c.y, rot: 0, flip: false, knock: false };
        imgs[l.id] = { img: img, file: file };
        layers.push(l);
        select(l);
        commit();
      };
      img.onerror = function () { addMsg.textContent = "That picture didn't work. Try a JPG or PNG."; };
      img.src = url;
    }

    function addText(text) {
      var c = zoneCenter();
      var l = {
        id: nextId++, type: "text", text: text || "Your text", font: lastFont, size: 40, bold: false, italic: false,
        align: "center", spacing: 0, lineHeight: 1.15, color: lastColor || (isDark(color) ? "#FFFFFF" : "#1C2B3A"), glitter: lastGlitter,
        stroke: isDark(color) ? "#1C2B3A" : "#FFFFFF", strokeW: 0, cx: c.x, cy: c.y, rot: 0
      };
      // start small enough to sit inside the stitch area
      var t = textInfo(l);
      if (t.w > c.z.w * 0.9) l.size = Math.max(10, l.size * (c.z.w * 0.9) / t.w);
      if (layers.length) {
        var g = groupBounds();
        l.cy = Math.min(c.z.y + c.z.h - l.size * 0.6, g.y2 + l.size * 0.75);
      }
      layers.push(l);
      select(l);
      commit();
      ensureFont(l.font);
      if (!text) startEdit(l); // type straight onto the preview
    }

    function applyZone(i) {
      zoneIdx = i; zoneChosen = true;
      var z = zoneBox(zone()), g = groupBounds();
      if (g) { // fit the whole design into the area, keeping its layout
        var gw = g.x2 - g.x, gh = g.y2 - g.y, fill = zone().fill || 0.9;
        var k = Math.min((z.w * fill) / gw, (z.h * fill) / gh);
        var gcx = (g.x + g.x2) / 2, gcy = (g.y + g.y2) / 2, tx = z.x + z.w / 2, ty = z.y + z.h / 2;
        layers.forEach(function (l) {
          l.cx = tx + (l.cx - gcx) * k;
          l.cy = ty + (l.cy - gcy) * k;
          scaleLayer(l, k);
        });
      }
      draw(); commit();
    }

    function scaleLayer(l, k) {
      if (l.type === "img") l.w = Math.max(12, l.w * k);
      else { l.size = Math.max(6, l.size * k); l.spacing *= k; l.strokeW *= k; }
    }

    function paintZones() {
      zonesRow.innerHTML = "";
      shape().zones.forEach(function (z, i) {
        var b = el("button", "eed-btn", z.label);
        b.type = "button";
        b.addEventListener("click", function () { applyZone(i); });
        zonesRow.appendChild(b);
      });
      boxPlace.style.display = shape().zones.length > 1 || layers.length ? "" : "none";
    }

    /* ---------- selection + the edit panel ---------- */
    function select(l) {
      if (editing && l !== editing) editor.blur();
      closePop();
      selected = l;
      paintEdit();
      draw();
    }

    function fontOptions(current) {
      var groups = {}, html = "";
      FONTS.forEach(function (f) { (groups[f.group] = groups[f.group] || []).push(f.name); });
      if (customFonts.length) groups["Your fonts"] = customFonts.slice();
      Object.keys(groups).forEach(function (g) {
        html += '<optgroup label="— ' + esc(g) + ' —">' + groups[g].map(function (n) {
          return '<option value="' + esc(n) + '" style="font-family:\'' + esc(n) + '\'"' + (n === current ? " selected" : "") + ">" + esc(n) + "</option>";
        }).join("") + "</optgroup>";
      });
      return html;
    }

    function colorRow(current, name) {
      return '<div class="eed-colors" data-colors="' + name + '">' +
        THREADS.map(function (c) { return '<button type="button" class="eed-dot' + (c === current ? " on" : "") + '" data-c="' + c + '" style="background:' + c + '" title="' + c + '"></button>'; }).join("") +
        '<label class="eed-pick" title="Pick any color"><input type="color" value="' + current + '" data-picker="' + name + '"></label>' +
        '<input type="text" class="eed-hex" value="' + current + '" data-hex="' + name + '" maxlength="7" aria-label="Color code"></div>' +
        (name === "color" && selected && selected.type === "text"
          ? '<div class="eed-glit"><span>Glitter</span>' + Object.keys(GLITTER).map(function (k) {
              return '<button type="button" class="eed-dot eed-gdot' + (selected.glitter === k ? " on" : "") + '" data-g="' + k + '" style="background:' + glitterSwatch(k) + '" title="' + GLITTER[k].label + ' glitter" aria-label="' + GLITTER[k].label + ' glitter"></button>';
            }).join("") + "</div>"
          : "");
    }
    function setGlitterUI(key) {
      [boxEdit, pop].forEach(function (box) {
        box.querySelectorAll(".eed-gdot").forEach(function (d) { d.classList.toggle("on", d.getAttribute("data-g") === key); });
        if (key) box.querySelectorAll('[data-colors="color"] .eed-dot').forEach(function (d) { d.classList.remove("on"); });
      });
    }

    function range(label, key, min, max, step, val, fmt) {
      return '<div class="eed-field"><label>' + label + '</label><div class="eed-range"><input type="range" data-k="' + key +
        '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"><span data-v="' + key + '">' + fmt(val) + "</span></div></div>";
    }

    function paintEdit() { paintEditPanel(); buildTbar(); }
    function paintEditPanel() {
      paintZones();
      var l = selected;
      if (!l) {
        boxEdit.innerHTML = '<h4>Edit</h4><p class="eed-hint">' + (layers.length ? "Tap your logo or words on the preview to change them." : "Add a logo or words above.") + "</p>";
        return;
      }
      if (l.type === "img") {
        boxEdit.innerHTML = '<h4>Picture</h4><div class="eed-two">' +
          '<button type="button" class="eed-btn' + (l.knock ? " on" : "") + '" data-act="knock">' + (l.knock ? "✓ " : "") + "Remove white background</button>" +
          '<button type="button" class="eed-btn" data-act="flip">↔ Flip</button></div>' +
          '<p class="eed-sub">Use “Remove white background” if your logo has a white box around it.</p>';
        return;
      }
      boxEdit.innerHTML = '<h4>Words</h4>' +
        '<div class="eed-field"><label>Text</label><textarea data-k="text" rows="2">' + esc(l.text) + "</textarea></div>" +
        '<div class="eed-field"><label>Font</label><select data-k="font" style="font-family:\'' + esc(l.font) + '\'">' + fontOptions(l.font) + "</select></div>" +
        '<div class="eed-field"><label>Color</label>' + colorRow(l.color, "color") + "</div>" +
        '<div class="eed-field"><label>Style and alignment</label><div class="eed-two">' +
          '<div class="eed-seg">' + styleBtn(l, "bold", "<b>B</b>", "Bold") + styleBtn(l, "italic", "<i>I</i>", "Italic") + styleBtn(l, "underline", "<u>U</u>", "Underline") + styleBtn(l, "strike", "<s>S</s>", "Strike-through") + styleBtn(l, "upper", "aA", "All capitals") + "</div>" +
          '<div class="eed-seg">' + ["left", "center", "right"].map(function (a) {
            return '<button type="button" data-align="' + a + '" class="' + (l.align === a ? "on" : "") + '" title="Align text ' + a + '" aria-label="Align text ' + a + '">' + ALIGN_ICONS[a] + "</button>";
          }).join("") + "</div></div></div>" +
        range("Size", "size", 8, 160, 1, Math.round(l.size), function (v) { return v; }) +
        '<details class="eed-adv"><summary>Advanced</summary>' +
          range("Letter spacing", "spacing", -5, 30, 0.5, l.spacing, function (v) { return v; }) +
          range("Line spacing", "lineHeight", 0.8, 2, 0.05, l.lineHeight, function (v) { return Number(v).toFixed(2); }) +
          range("Outline", "strokeW", 0, 8, 0.5, l.strokeW, function (v) { return Number(v) ? v : "off"; }) +
          range("Transparency", "opacity", 0.1, 1, 0.05, l.opacity == null ? 1 : l.opacity, pct) +
          '<div class="eed-field" data-outline' + (l.strokeW > 0 ? "" : ' hidden') + '><label>Outline color</label>' + colorRow(l.stroke, "stroke") + "</div>" +
          // any font: staff only (the mockup tool), since they know what will sew well
          (opts.anyFont ? '<div class="eed-field"><label>Use another font: any Google Font, by name</label><div class="eed-inline"><input type="text" data-gfont placeholder="e.g. Yellowtail"><button type="button" class="eed-btn" data-act="gfont">Load</button></div></div>' +
          '<div class="eed-field"><label>Or upload a font file (.ttf, .otf, .woff)</label><input type="file" data-ffile accept=".ttf,.otf,.woff,.woff2"></div>' +
          '<div class="eed-msg" data-fmsg></div>' : "") + '</details>';
    }

    function setColorUI(name, hex) {
      [boxEdit, pop].forEach(function (box) {
        box.querySelectorAll('[data-colors="' + name + '"] .eed-dot').forEach(function (d) { d.classList.toggle("on", d.getAttribute("data-c") === hex); });
        var p = box.querySelector('[data-picker="' + name + '"]'); if (p) p.value = hex;
        var h = box.querySelector('[data-hex="' + name + '"]'); if (h && document.activeElement !== h) h.value = hex;
      });
    }
    function pct(v) { return Math.round(Number(v) * 100) + "%"; }
    function styleBtn(l, k, label, title) {
      return '<button type="button" data-t="' + k + '" class="' + (l[k] ? "on" : "") + '" title="' + title + '" aria-label="' + title + '" aria-pressed="' + !!l[k] + '">' + label + "</button>";
    }

    function setProp(k, v) {
      var l = selected;
      if (!l) return;
      if (k === "size" || k === "spacing" || k === "lineHeight" || k === "strokeW" || k === "opacity") l[k] = Number(v);
      else l[k] = v;
      if (k === "font") {
        lastFont = v; ensureFont(v);
        [boxEdit.querySelector('select[data-k="font"]'), tbar.querySelector('select[data-tb="font"]')].forEach(function (f) {
          if (f) { f.value = v; f.style.fontFamily = "'" + v + "'"; }
        });
      }
      if (k === "color") { lastColor = v; if (l.glitter) { l.glitter = ""; lastGlitter = ""; setGlitterUI(""); } }
      if (k === "strokeW") [boxEdit, pop].forEach(function (box) { var o = box.querySelector("[data-outline]"); if (o) o.hidden = !(l.strokeW > 0); });
      if (k === "text" && editing === l && editor.value !== v) editor.value = v;
      draw(); commitSoon();
    }

    function onEditInput(e) {
      var t = e.target, k = t.getAttribute("data-k");
      if (k) {
        setProp(k, t.value);
        var txt = k === "lineHeight" ? Number(t.value).toFixed(2) : k === "strokeW" && !Number(t.value) ? "off" : k === "opacity" ? pct(t.value) : t.value;
        [boxEdit, pop].forEach(function (box) { // keep the panel and the popover in step
          var v = box.querySelector('[data-v="' + k + '"]'); if (v) v.textContent = txt;
          var o = box.querySelector('input[data-k="' + k + '"]'); if (o && o !== t) o.value = t.value;
        });
        return;
      }
      var pk = t.getAttribute("data-picker");
      if (pk) { var hx = t.value.toUpperCase(); setProp(pk, hx); setColorUI(pk, hx); return; }
      var hk = t.getAttribute("data-hex");
      if (hk) { var ok = cleanHex(t.value); if (ok) { setProp(hk, ok); setColorUI(hk, ok); } }
    }
    boxEdit.addEventListener("input", onEditInput);
    pop.addEventListener("input", onEditInput);
    boxEdit.addEventListener("change", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-ffile")) loadFontFile(t.files[0]);
    });
    function toggleText(p) {
      var l = selected;
      if (!l || l.type !== "text") return;
      l[p] = !l[p];
      paintEditPanel(); draw(); commit();
    }
    function onEditClick(e) {
      var t = e.target.closest("button");
      if (!t || !selected) return;
      var l = selected;
      if (t.hasAttribute("data-g")) {
        var gk = t.getAttribute("data-g");
        l.glitter = gk; l.color = GLITTER[gk].base; lastGlitter = gk; lastColor = l.color;
        setGlitterUI(gk); setColorUI("color", l.color); setGlitterUI(gk); syncTbar(); draw(); commit();
        return;
      }
      if (t.hasAttribute("data-c")) { var c = t.getAttribute("data-c"), name = t.parentNode.getAttribute("data-colors"); setProp(name, c); setColorUI(name, c); return; }
      if (t.hasAttribute("data-t")) { toggleText(t.getAttribute("data-t")); return; }
      if (t.hasAttribute("data-align")) {
        l.align = t.getAttribute("data-align");
        t.parentNode.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b === t); });
        draw(); commit(); return;
      }
      var a = t.getAttribute("data-act");
      if (a === "knock") { l.knock = !l.knock; paintEdit(); draw(); commit(); }
      if (a === "flip") { l.flip = !l.flip; draw(); commit(); }
      if (a === "gfont") loadGoogleFont(boxEdit.querySelector("[data-gfont]").value);
    }
    boxEdit.addEventListener("click", onEditClick);
    pop.addEventListener("click", onEditClick);

    /* ---------- the toolbar above the preview ---------- */
    var I_SPACE = '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4v12M17.5 4v12M6.5 14.5l3.5-9 3.5 9M7.8 11.3h4.4"/></svg>';
    var I_FADE = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg>';
    var I_EDIT = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 3.5l3 3L7 16H4v-3z"/></svg>';
    function tb(k, label, title, on) {
      return '<button type="button" data-tb="' + k + '" title="' + title + '" aria-label="' + title + '"' + (on != null ? ' aria-pressed="' + !!on + '" class="' + (on ? "on" : "") + '"' : "") + ">" + label + "</button>";
    }
    var SEP = '<span class="eed-tb-sep"></span>';
    function buildTbar() {
      var l = selected;
      closePop();
      if (!l) { tbar.innerHTML = '<span class="eed-tb-hint">' + (layers.length ? "Tap your words or logo to edit them here." : "Add a logo or words, then style them here.") + "</span>"; return; }
      if (l.type === "img") {
        tbar.innerHTML = tb("knock", (l.knock ? "✓ " : "") + "Remove white background", "Make a white background see-through", l.knock) +
          tb("flip", "↔ Flip", "Flip the picture") + SEP + tb("pop:opacity", I_FADE, "Transparency");
        return;
      }
      tbar.innerHTML =
        '<select data-tb="font" title="Font" aria-label="Font" style="font-family:\'' + esc(l.font) + '\'">' + fontOptions(l.font) + "</select>" +
        '<div class="eed-tb-size">' + tb("size-", "−", "Smaller") + '<input type="number" data-tb="size" min="6" max="300" aria-label="Font size">' + tb("size+", "+", "Bigger") + "</div>" +
        '<button type="button" data-tb="pop:color" class="eed-tb-color" title="Text color" aria-label="Text color"><b>A</b><i></i></button>' + SEP +
        tb("bold", "<b>B</b>", "Bold (Ctrl+B)", l.bold) + tb("italic", '<i style="font-family:Georgia,serif">I</i>', "Italic (Ctrl+I)", l.italic) +
        tb("underline", "<u>U</u>", "Underline (Ctrl+U)", l.underline) + tb("strike", "<s>S</s>", "Strike-through", l.strike) +
        tb("upper", "aA", "All capitals", l.upper) + SEP +
        tb("align", ALIGN_ICONS[l.align], "Alignment") + tb("pop:spacing", I_SPACE, "Spacing") +
        tb("pop:outline", "Outline", "Outline around the letters", l.strokeW > 0) + tb("pop:opacity", I_FADE, "Transparency") + SEP +
        tb("edit", I_EDIT + " Edit", "Type on the preview");
      syncTbar();
    }
    // keep the toolbar showing the selected thing's current settings
    function syncTbar() {
      var l = selected;
      if (!l || l.type !== "text") return;
      var si = tbar.querySelector('input[data-tb="size"]');
      if (si && document.activeElement !== si) si.value = Math.round(l.size);
      var ci = tbar.querySelector(".eed-tb-color i"); if (ci) ci.style.background = l.glitter && GLITTER[l.glitter] ? glitterSwatch(l.glitter) : l.color;
      ["bold", "italic", "underline", "strike", "upper"].forEach(function (k) {
        var b = tbar.querySelector('[data-tb="' + k + '"]');
        if (b) { b.classList.toggle("on", !!l[k]); b.setAttribute("aria-pressed", !!l[k]); }
      });
      var ab = tbar.querySelector('[data-tb="align"]');
      if (ab && ab.getAttribute("data-a") !== l.align) { ab.innerHTML = ALIGN_ICONS[l.align]; ab.setAttribute("data-a", l.align); }
      var ob = tbar.querySelector('[data-tb="pop:outline"]'); if (ob) ob.classList.toggle("on", l.strokeW > 0);
    }
    tbar.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-tb]");
      if (!b || !selected) return;
      var l = selected, k = b.getAttribute("data-tb");
      if (k.indexOf("pop:") === 0) { openPop(k.slice(4), b); return; }
      if (k === "size-" || k === "size+") { setProp("size", Math.max(6, Math.min(300, Math.round(l.size) + (k === "size+" ? 1 : -1)))); syncPanelSize(); return; }
      if (k === "align") { l.align = { left: "center", center: "right", right: "left" }[l.align] || "center"; paintEditPanel(); draw(); commit(); return; }
      if (k === "edit") { startEdit(l); return; }
      if (k === "knock") { l.knock = !l.knock; paintEdit(); draw(); commit(); return; }
      if (k === "flip") { l.flip = !l.flip; draw(); commit(); return; }
      toggleText(k);
    });
    tbar.addEventListener("change", function (e) {
      var t = e.target;
      if (t.getAttribute("data-tb") === "font") { setProp("font", t.value); commit(); }
    });
    tbar.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute("data-tb") === "size" && Number(t.value) >= 6) { setProp("size", Math.min(300, Number(t.value))); syncPanelSize(); }
    });
    function syncPanelSize() {
      if (!selected) return;
      var r = boxEdit.querySelector('input[data-k="size"]'), v = boxEdit.querySelector('[data-v="size"]');
      if (r) r.value = Math.round(selected.size);
      if (v) v.textContent = Math.round(selected.size);
    }
    function openPop(kind, b) {
      if (popKind === kind && !pop.hidden) { closePop(); return; }
      var l = selected;
      if (!l) return;
      var fade = range("Transparency", "opacity", 0.1, 1, 0.05, l.opacity == null ? 1 : l.opacity, pct);
      pop.innerHTML =
        kind === "color" ? "<h5>Text color</h5>" + colorRow(l.color, "color") :
        kind === "spacing" ? range("Letter spacing", "spacing", -5, 30, 0.5, l.spacing, function (v) { return v; }) +
                             range("Line spacing", "lineHeight", 0.8, 2, 0.05, l.lineHeight, function (v) { return Number(v).toFixed(2); }) :
        kind === "outline" ? range("Outline", "strokeW", 0, 8, 0.5, l.strokeW, function (v) { return Number(v) ? v : "off"; }) +
                             '<div class="eed-field" data-outline' + (l.strokeW > 0 ? "" : " hidden") + "><label>Outline color</label>" + colorRow(l.stroke, "stroke") + "</div>" :
        fade;
      popKind = kind;
      pop.hidden = false;
      var sr = stage.getBoundingClientRect(), br = b.getBoundingClientRect(), tr = tbar.getBoundingClientRect();
      var left = Math.max(8, Math.min(sr.width - pop.offsetWidth - 8, br.left - sr.left - 10));
      pop.style.left = left + "px";
      pop.style.top = (tr.bottom - sr.top + 6) + "px";
    }
    function closePop() { pop.hidden = true; popKind = null; }
    document.addEventListener("pointerdown", function (e) {
      if (!pop.hidden && !pop.contains(e.target) && !tbar.contains(e.target)) closePop();
    });

    /* ---------- typing straight onto the preview ---------- */
    function styleEditor() {
      var l = editing;
      if (!l) return;
      var u = unit(), t = textInfo(l), sw = l.strokeW / u, sp = Math.max(0, l.spacing / u);
      var w = t.w / u + 6 + sp, h = t.h / u + 2, s = editor.style;
      s.left = (canvas.offsetLeft + l.cx / u - w / 2) + "px";
      s.top = (canvas.offsetTop + l.cy / u - h / 2) + "px";
      s.width = w + "px"; s.height = h + "px";
      s.padding = (1 + sw) + "px " + (3 + sw) + "px";
      s.font = (l.italic ? "italic " : "") + (l.bold ? "700 " : "400 ") + (l.size / u) + "px/" + (l.size * l.lineHeight / u) + "px \"" + l.font + "\", Georgia, serif";
      s.letterSpacing = (l.spacing / u) + "px";
      s.color = l.color; s.textAlign = l.align;
      s.textTransform = l.upper ? "uppercase" : "none";
      s.textDecoration = [l.underline ? "underline" : "", l.strike ? "line-through" : ""].join(" ").trim() || "none";
      s.opacity = l.opacity == null ? 1 : l.opacity;
      s.webkitTextStroke = l.strokeW > 0 ? (sw * 2) + "px " + l.stroke : "";
      s.paintOrder = "stroke fill";
      s.transform = "rotate(" + l.rot + "rad)";
    }
    function startEdit(l) {
      if (!l || l.type !== "text" || v3d) return;
      closePop();
      if (selected !== l) { selected = l; paintEdit(); }
      editing = l;
      editor.value = l.text;
      editor.hidden = false;
      draw();
      editor.focus();
      editor.select();
    }
    function finishEdit() {
      if (!editing) return;
      var l = editing;
      editing = null;
      editor.hidden = true;
      if (!String(l.text).trim()) { // typed nothing: take the empty box away
        layers.splice(layers.indexOf(l), 1);
        if (selected === l) selected = null;
        paintEdit();
      } else paintEditPanel();
      draw(); commit();
    }
    editor.addEventListener("input", function () {
      if (!editing) return;
      editing.text = editor.value;
      var pt = boxEdit.querySelector('textarea[data-k="text"]'); if (pt) pt.value = editor.value;
      draw(); commitSoon();
    });
    editor.addEventListener("blur", finishEdit);
    editor.addEventListener("keydown", function (e) {
      var mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); editor.blur(); } // stop typing, keep it selected
      else if (mod && (k === "b" || k === "i" || k === "u")) { e.preventDefault(); toggleText({ b: "bold", i: "italic", u: "underline" }[k]); }
    });

    /* ---------- fonts ---------- */
    function ensureFont(name) {
      if (!document.fonts || !document.fonts.load) return;
      Promise.all([document.fonts.load("400 40px \"" + name + "\""), document.fonts.load("700 40px \"" + name + "\"")])
        .then(function () { draw(); }).catch(function () {});
    }
    function fontMsg(m, ok) {
      var f = boxEdit.querySelector("[data-fmsg]");
      if (f) { f.textContent = m; f.style.color = ok ? "#2E7D4F" : ""; }
    }
    function addCustomFont(name) {
      var builtIn = FONTS.some(function (f) { return f.name === name; });
      if (!builtIn && customFonts.indexOf(name) < 0) customFonts.push(name);
      setProp("font", name);
      var sel = boxEdit.querySelector('select[data-k="font"]');
      if (sel) { sel.innerHTML = fontOptions(name); sel.style.fontFamily = "'" + name + "'"; }
      fontMsg("“" + name + "” is ready. It's now in the font list.", true);
      commit();
    }
    function loadGoogleFont(name) {
      name = String(name || "").trim().replace(/\s+/g, " ");
      if (!/^[A-Za-z0-9 ]{2,40}$/.test(name)) { fontMsg("Type the font's name exactly as it appears on fonts.google.com."); return; }
      fontMsg("Loading…", true);
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=" + name.replace(/ /g, "+") + "&display=swap";
      link.onload = function () {
        document.fonts.load("40px \"" + name + "\"").then(function (list) {
          if (list && list.length) addCustomFont(name);
          else fontMsg("Couldn't find “" + name + "”. Check the spelling on fonts.google.com.");
        });
      };
      link.onerror = function () { fontMsg("Couldn't find “" + name + "”. Check the spelling on fonts.google.com."); };
      document.head.appendChild(link);
    }
    function loadFontFile(file) {
      if (!file) return;
      var name = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9 ]+/g, " ").trim() || "My Font";
      fontMsg("Loading…", true);
      file.arrayBuffer().then(function (buf) {
        var face = new FontFace(name, buf);
        return face.load().then(function (f) { document.fonts.add(f); addCustomFont(name); });
      }).catch(function () { fontMsg("That file isn't a font this browser can use. Try a .ttf or .otf file."); });
    }

    /* ---------- add buttons ---------- */
    boxAdd.addEventListener("click", function (e) {
      var b = e.target.closest("[data-add]");
      if (!b) return;
      if (b.getAttribute("data-add") === "img") picker.click(); else addText("");
    });
    picker.addEventListener("change", function () { addImage(picker.files[0]); picker.value = ""; });

    /* ---------- floating toolbar ---------- */
    function layerIndex(l) { return layers.indexOf(l); }
    floatBar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-a]");
      if (!b || !selected) return;
      var a = b.getAttribute("data-a"), i = layerIndex(selected);
      if (a === "del") removeSelected();
      if (a === "dup") duplicate();
      if (a === "up" && i < layers.length - 1) { layers.splice(i, 1); layers.splice(i + 1, 0, selected); draw(); commit(); }
      if (a === "down" && i > 0) { layers.splice(i, 1); layers.splice(i - 1, 0, selected); draw(); commit(); }
    });
    function removeSelected() {
      if (!selected) return;
      layers.splice(layerIndex(selected), 1);
      selected = null;
      paintEdit(); draw(); commit();
    }
    function duplicate() {
      if (!selected) return;
      var copy = JSON.parse(JSON.stringify(selected));
      copy.id = nextId++;
      copy.cx += 14; copy.cy += 14;
      if (copy.type === "img") imgs[copy.id] = imgs[selected.id];
      layers.push(copy);
      select(copy); commit();
    }

    /* ---------- mouse / finger on the preview ---------- */
    function pos(e) {
      var r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
    }
    function hitLayer(p) {
      var u = unit();
      for (var i = layers.length - 1; i >= 0; i--) {
        var l = layers[i], q = toLocal(l, p), sz = size(l), pad = 10 * u;
        if (Math.abs(q.x) <= sz.w / 2 + pad && Math.abs(q.y) <= sz.h / 2 + pad) return l;
      }
      return null;
    }
    function hitHandle(p) {
      if (!selected) return null;
      var hp = handlePoints(selected), u = unit(), r = 16 * u;
      if (Math.hypot(p.x - hp.rot.x, p.y - hp.rot.y) <= r) return { kind: "rot" };
      for (var i = 0; i < 4; i++) if (Math.hypot(p.x - hp.corners[i].x, p.y - hp.corners[i].y) <= r) return { kind: "scale" };
      return null;
    }

    var drag = null;
    canvas.addEventListener("pointerdown", function (e) {
      if (editing) editor.blur();
      var p = pos(e), h = hitHandle(p);
      if (h) {
        var l = selected;
        drag = h.kind === "rot"
          ? { kind: "rot", l: l, a0: Math.atan2(p.y - l.cy, p.x - l.cx), rot0: l.rot }
          : { kind: "scale", l: l, d0: Math.hypot(p.x - l.cx, p.y - l.cy) || 1, snap: JSON.parse(JSON.stringify(l)) };
      } else {
        var hit = hitLayer(p), was = !!hit && hit === selected;
        if (hit !== selected) select(hit);
        if (hit) drag = { kind: "move", l: hit, dx: p.x - hit.cx, dy: p.y - hit.cy, moved: false, was: was, p0: p };
      }
      if (drag) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
        floatBar.classList.remove("show");
      }
    });
    canvas.addEventListener("pointermove", function (e) {
      var p = pos(e);
      if (!drag) {
        var h = hitHandle(p);
        canvas.style.cursor = h ? (h.kind === "rot" ? "grab" : "nwse-resize") : hitLayer(p) ? "move" : "default";
        return;
      }
      var l = drag.l;
      if (drag.kind === "move") {
        if (!drag.moved && Math.hypot(p.x - drag.p0.x, p.y - drag.p0.y) < 3 * unit()) return; // a tap, not a drag
        var nx = p.x - drag.dx, ny = p.y - drag.dy, z = zoneBox(zone()), snap = 6 * unit();
        guides.v = Math.abs(nx - (z.x + z.w / 2)) < snap;
        guides.h = Math.abs(ny - (z.y + z.h / 2)) < snap;
        l.cx = guides.v ? z.x + z.w / 2 : Math.max(0, Math.min(W, nx));
        l.cy = guides.h ? z.y + z.h / 2 : Math.max(0, Math.min(H, ny));
        drag.moved = true;
      } else if (drag.kind === "scale") {
        var k = Math.hypot(p.x - l.cx, p.y - l.cy) / drag.d0;
        var s = drag.snap;
        if (l.type === "img") l.w = Math.max(12, s.w * k);
        else { l.size = Math.max(6, Math.min(300, s.size * k)); l.spacing = s.spacing * k; l.strokeW = s.strokeW * k; }
      } else {
        var a = drag.rot0 + Math.atan2(p.y - l.cy, p.x - l.cx) - drag.a0;
        var deg = a * 180 / Math.PI, near = Math.round(deg / 45) * 45;
        if (Math.abs(deg - near) < 4) a = near * Math.PI / 180;
        l.rot = a;
      }
      draw();
    });
    function endDrag() {
      if (!drag) return;
      var changed = drag.kind !== "move" || drag.moved;
      var tapAgain = drag.kind === "move" && !drag.moved && drag.was && drag.l.type === "text" ? drag.l : null;
      drag = null;
      guides.v = guides.h = false;
      if (selected && selected.type === "text") {
        var r = boxEdit.querySelector('input[data-k="size"]'), v = boxEdit.querySelector('[data-v="size"]');
        if (r) r.value = Math.round(selected.size);
        if (v) v.textContent = Math.round(selected.size);
      }
      draw();
      if (changed) commit();
      if (tapAgain) startEdit(tapAgain);
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    // let the page scroll unless a finger lands on the design
    canvas.addEventListener("touchstart", function (e) {
      var t = e.touches[0];
      if (t && (hitHandle(pos(t)) || hitLayer(pos(t)))) e.preventDefault();
    }, { passive: false });

    // keyboard: delete, arrows, duplicate, undo/redo, escape
    document.addEventListener("keydown", function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (!root.isConnected || root.offsetParent === null) return;
      var mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); (e.shiftKey ? redoBtn : undoBtn).click(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redoBtn.click(); return; }
      if (!selected) return;
      var key = e.key.toLowerCase();
      if (mod && selected.type === "text" && (key === "b" || key === "i" || key === "u")) { e.preventDefault(); toggleText({ b: "bold", i: "italic", u: "underline" }[key]); return; }
      if (e.key === "Enter" && selected.type === "text") { e.preventDefault(); startEdit(selected); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeSelected(); }
      else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); duplicate(); }
      else if (e.key === "Escape") { select(null); }
      else if (/^Arrow/.test(e.key)) {
        e.preventDefault();
        var step = e.shiftKey ? 10 : 1;
        if (e.key === "ArrowLeft") selected.cx -= step;
        if (e.key === "ArrowRight") selected.cx += step;
        if (e.key === "ArrowUp") selected.cy -= step;
        if (e.key === "ArrowDown") selected.cy += step;
        draw(); commitSoon();
      }
    });

    // drop a picture onto the preview
    ["dragenter", "dragover"].forEach(function (ev) { stage.addEventListener(ev, function (e) { e.preventDefault(); stage.classList.add("drop"); }); });
    ["dragleave", "drop"].forEach(function (ev) { stage.addEventListener(ev, function (e) { e.preventDefault(); stage.classList.remove("drop"); }); });
    stage.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type)) addImage(f);
      else if (f) addMsg.textContent = "That file isn't a picture. Try a JPG or PNG.";
    });
    window.addEventListener("resize", function () { draw(); });

    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { draw(); });

    paintEdit();
    draw();
    commit();
    loadPhoto(shape().src, function () { draw(); });
    Object.keys(SHAPES).forEach(function (k) { loadPhoto(SHAPES[k].src, function () {}); if (SHAPES[k].back) loadPhoto(SHAPES[k].back.src, function () {}); });
    paintSides();
    paint3dBtn();

    /* ---------- front / back ---------- */
    function swapSides() {
      var cur = { layers: layers, zoneIdx: zoneIdx, zoneChosen: zoneChosen };
      layers = other.layers; zoneIdx = other.zoneIdx; zoneChosen = other.zoneChosen;
      other = cur;
      side = side === "front" ? "back" : "front";
    }
    function paintSides() {
      sidesEl.hidden = !item().back;
      Array.prototype.forEach.call(sidesEl.children, function (b) { b.classList.toggle("on", b.getAttribute("data-side") === side); });
    }
    function setSide(sd, instant) {
      if (editing) editor.blur();
      if (sd === side || (sd === "back" && !item().back)) return;
      if (v3d) v3d.view(sd);
      var go = function () {
        swapSides(); selected = null;
        loadPhoto(shape().src, function () { draw(); });
        paintSides(); paintZones(); paintEdit(); draw(); commit();
      };
      if (instant || !canvas.isConnected) { go(); return; }
      canvas.classList.add("flip-out");
      setTimeout(function () {
        go();
        canvas.classList.remove("flip-out"); canvas.classList.add("flip-in");
        void canvas.offsetWidth;
        canvas.classList.remove("flip-in");
      }, 120);
    }
    sidesEl.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-side]");
      if (b) setSide(b.getAttribute("data-side"));
    });
    // run fn with a given side on screen, then put things back (for exports)
    function onSide(sd, fn) {
      if (!sd || sd === side || (sd === "back" && !item().back)) return fn();
      swapSides();
      try { return fn(); } finally { swapSides(); }
    }
    function sideLayers(sd) { return sd === side ? layers : (sd === "back" && !item().back ? [] : other.layers); }
    function allLayers() { return sideLayers("front").concat(sideLayers("back")); }
    function zoneLabel(sd) {
      var st = sd === side ? { zoneIdx: zoneIdx } : other, zs = faceOf(sd).zones;
      return zs[Math.min(st.zoneIdx, zs.length - 1)].label;
    }
    // the design alone, laid over exactly the photo's area (for the 3D view)
    function sideArt(sd, px) {
      return onSide(sd, function () {
        if (!photo() || !layers.length) return null;
        var f = frame(), k = (px || 1536) / f.w;
        var c = document.createElement("canvas");
        c.width = Math.round(f.w * k); c.height = Math.round(f.h * k);
        var x = c.getContext("2d");
        x.setTransform(k, 0, 0, k, -f.x * k, -f.y * k);
        layers.forEach(function (l) { paintLayer(x, l); });
        return c;
      });
    }

    /* ---------- 3D view (desktop) ---------- */
    var v3d = null, v3dBox = null, v3dTimer = null, v3dOpening = false;
    function paint3dBtn() { btn3d.hidden = !(CAN_3D && THREE_D.indexOf(shapeName) >= 0) || !!v3d; }
    function place3d() {
      if (!v3dBox) return;
      v3dBox.style.left = canvas.offsetLeft + "px"; v3dBox.style.top = canvas.offsetTop + "px";
      v3dBox.style.width = canvas.offsetWidth + "px"; v3dBox.style.height = canvas.offsetHeight + "px";
    }
    function refresh3d() {
      clearTimeout(v3dTimer);
      v3dTimer = setTimeout(function () {
        if (!v3d) return;
        v3d.setColor(color);
        v3d.setArt(sideArt("front"), item().back ? sideArt("back") : null);
      }, 120);
    }
    function close3d(msg) {
      if (v3d) v3d.close();
      v3d = null;
      if (v3dBox) v3dBox.remove();
      v3dBox = null;
      paint3dBtn();
      if (msg) { tip.textContent = msg; }
    }
    function open3d() {
      if (v3d || v3dOpening) return;
      v3dOpening = true;
      select(null);
      v3dBox = el("div", "eed-3d");
      var msg = el("div", "eed-3dmsg", "Loading 3D…");
      var bar = el("div", "eed-3dbar");
      bar.innerHTML = '<button type="button" data-v="front">Front</button>' +
        (item().back || shapeName === "towel" || shapeName === "hat" ? '<button type="button" data-v="back">Back</button>' : "") +
        '<button type="button" data-v="reset">Reset</button><button type="button" class="done" data-v="close">✓ Back to editing</button>';
      v3dBox.appendChild(msg); v3dBox.appendChild(bar);
      btn3d.hidden = true;
      stage.appendChild(v3dBox);
      place3d();
      var sh = item(), photoBack = sh.back ? sh.back.src : (shapeName === "towel" ? sh.src : null);
      var shapeAtOpen = shapeName;
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-v]"); if (!b) return;
        var a = b.getAttribute("data-v");
        if (a === "close") { close3d(); draw(); }
        else if (v3d) { if (a === "reset") v3d.reset(); else v3d.view(a); }
      });
      import("/viewer3d.js" + (VER ? "?v=" + VER : "")).then(function (m) {
        if (!v3dBox || shapeName !== shapeAtOpen) return null;
        return m.open(v3dBox, {
          shape: shapeName, color: color, photoFront: sh.src, photoBack: photoBack,
          insideFront: INSIDE[sh.src] ? INSIDE[sh.src].pts : null, insideColor: INSIDE_COLOR,
          artFront: sideArt("front"), artBack: sh.back ? sideArt("back") : null,
          onSlow: function () { close3d("3D is a bit slow on this computer, so here's the flat picture. Use Front and Back above to flip it."); draw(); }
        });
      }).then(function (api) {
        v3dOpening = false;
        if (!api) return;
        if (!v3dBox) { api.close(); return; }
        v3d = api;
        msg.textContent = "Drag to spin it around";
        setTimeout(function () { if (msg.isConnected) msg.style.opacity = "0"; }, 3500);
        root._v3d = api;
      }).catch(function (err) {
        if (window.console) console.error("3D view:", err);
        v3dOpening = false;
        close3d("3D didn't load on this computer, so here's the flat picture.");
      });
    }
    btn3d.addEventListener("click", open3d);
    window.addEventListener("resize", place3d);
    if (window.ResizeObserver) new ResizeObserver(place3d).observe(stage);

    /* ---------- exports ---------- */
    function renderArt(dpi) {
      var g = groupBounds();
      if (!g) return null;
      var ppi = pxPerInch(), pad = 2;
      var wIn = (g.x2 - g.x) / ppi, hIn = (g.y2 - g.y) / ppi;
      var k = Math.min(dpi / ppi, 4000 / Math.max(g.x2 - g.x, g.y2 - g.y));
      var c = document.createElement("canvas");
      c.width = Math.ceil((g.x2 - g.x) * k) + pad * 2;
      c.height = Math.ceil((g.y2 - g.y) * k) + pad * 2;
      var x = c.getContext("2d");
      x.setTransform(k, 0, 0, k, pad - g.x * k, pad - g.y * k);
      layers.forEach(function (l) { paintLayer(x, l); });
      return { canvas: c, widthIn: wIn, heightIn: hIn, pxPerIn: k * ppi };
    }

    function blobOf(type, quality, sd) {
      return new Promise(function (resolve) {
        var go = function () {
          var keep = selected, swapped = false;
          if (sd && sd !== side && !(sd === "back" && !item().back)) { swapSides(); swapped = true; keep = null; }
          selected = null;
          draw(true);
          // copy now so we can put the screen back straight away
          var c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height;
          c.getContext("2d").drawImage(canvas, 0, 0);
          if (swapped) swapSides();
          selected = keep; draw();
          c.toBlob(function (b) { resolve(b); }, type || "image/png", quality);
        };
        if (sd) loadPhoto(faceOf(sd).src, go); else go();
      });
    }

    /* ---------- what the pages use ---------- */
    return {
      setShape: function (name) {
        if (!SHAPES[name] || name === shapeName) return;
        if (editing) editor.blur();
        if (v3d || v3dBox) close3d();
        if (side === "back" && !SHAPES[name].back) swapSides(); // that item has no back: show the front
        shapeName = name;
        applyShapeDefaults(name);
        zoneIdx = 0; zoneChosen = false; other.zoneIdx = 0; other.zoneChosen = false;
        selected = null;
        var refit = function () {
          if (!layers.length || !photo()) return;
          var to = zoneBox(zone()), g = groupBounds();
          var gw = g.x2 - g.x, gh = g.y2 - g.y, fill = zone().fill || 0.9;
          var k = Math.min(1.6, (to.w * fill) / gw, (to.h * fill) / gh);
          var gcx = (g.x + g.x2) / 2, gcy = (g.y + g.y2) / 2;
          layers.forEach(function (l) {
            l.cx = to.x + to.w / 2 + (l.cx - gcx) * k;
            l.cy = to.y + to.h / 2 + (l.cy - gcy) * k;
            scaleLayer(l, k);
          });
        };
        var srcs = [SHAPES[name].src].concat(SHAPES[name].back ? [SHAPES[name].back.src] : []), left = srcs.length;
        srcs.forEach(function (src) {
          loadPhoto(src, function () {
            if (--left || shapeName !== name) return;
            refit();
            if (item().back) { swapSides(); refit(); swapSides(); }
            paintEdit(); draw(); commit();
          });
        });
        paintSides(); paintZones(); paint3dBtn(); draw();
      },
      setSide: function (sd) { setSide(sd); },
      getSide: function () { return side; },
      hasBack: function () { return !!item().back; },
      hasSide: function (sd) { return sideLayers(sd).length > 0; },
      getSideArt: sideArt,
      getColor: function () { return color; },
      getShape: function () { return shapeName; },
      setColor: function (hex) {
        var before = isDark(color);
        color = hex;
        // keep automatic lettering readable when the item flips light/dark
        if (before !== isDark(color)) layers.forEach(function (l) {
          if (l.type === "text" && !lastColor) l.color = isDark(color) ? "#FFFFFF" : "#1C2B3A";
        });
        paintEdit(); draw();
      },
      addImage: addImage,
      addText: addText,
      hasContent: function () { return allLayers().length > 0; },
      getText: function () {
        return allLayers().filter(function (l) { return l.type === "text"; }).map(function (l) { return (l.upper ? l.text.toUpperCase() : l.text).replace(/\n/g, " "); }).join(" / ");
      },
      getFiles: function () {
        var seen = [];
        allLayers().forEach(function (l) { var r = imgs[l.id]; if (l.type === "img" && r && seen.indexOf(r.file) < 0) seen.push(r.file); });
        return seen;
      },
      getFonts: function () {
        var f = [];
        allLayers().forEach(function (l) { if (l.type === "text" && f.indexOf(l.font) < 0) f.push(l.font); });
        return f;
      },
      getPlacement: function () {
        function glitterNote() {
          var g = [];
          allLayers().forEach(function (l) { if (l.type === "text" && l.glitter && GLITTER[l.glitter] && g.indexOf(GLITTER[l.glitter].label) < 0) g.push(GLITTER[l.glitter].label); });
          return g.length ? " · Glitter: " + g.join(", ") : "";
        }
        var f = sideLayers("front").length, b = sideLayers("back").length;
        if (f && b) return "Front: " + zoneLabel("front") + " · Back: " + zoneLabel("back") + glitterNote();
        if (b) return "Back: " + zoneLabel("back") + glitterNote();
        return f ? zoneLabel("front") + glitterNote() : "";
      },
      getSizeInches: function (sd) {
        return onSide(sd, function () {
          var g = groupBounds();
          return g ? { w: (g.x2 - g.x) / pxPerInch(), h: (g.y2 - g.y) / pxPerInch() } : null;
        });
      },
      onChange: function (fn) { root._onchange = fn; },
      clear: function () {
        if (editing) editor.blur();
        layers = []; selected = null; zoneIdx = 0; zoneChosen = false;
        other = { layers: [], zoneIdx: 0, zoneChosen: false };
        if (side === "back") { side = "front"; paintSides(); paintZones(); }
        paintEdit(); draw(); commit();
      },
      exportBlob: function (sd) { return blobOf("image/png", undefined, sd); },
      exportMockup: function (type, sd) { return blobOf(type || "image/png", 0.92, sd); },
      exportArt: function (dpi, sd) { return onSide(sd, function () { return renderArt(dpi || 300); }); }
    };
  }

  window.EEDesigner = { create: create, shapes: Object.keys(SHAPES), tintPhoto: tintPhoto };
})();
