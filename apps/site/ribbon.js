/* The hero's one moving thing: a four-strand ribbon, drawn in real perspective, running from the sending
   device to the receiving one. Each strand is one of the four things Narad carries (files, text, clipboard,
   chat), in the same colours the rest of the page uses for them.

   Canvas 2D on purpose: it exists everywhere, it is sharp at any pixel density, and there is no GPU context
   to lose. The same loop also plays the small transfer shown on the two mock screens. */
(function () {
  var host = document.querySelector('[data-stage]');
  if (!host) return;
  var canvas = host.querySelector('canvas');
  var ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  var devA = host.querySelector('[data-dev="a"]'), devB = host.querySelector('[data-dev="b"]');
  if (!ctx || !devA || !devB) { host.classList.add('still'); return; }

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var still = reduce || host.hasAttribute('data-still');
  var root = document.documentElement;

  // across the ribbon as it leaves the sender: text, chat, clipboard, files
  var STRANDS = [[201, 247, 58], [255, 61, 142], [124, 77, 255], [37, 99, 255]];
  var NS = STRANDS.length, MAX = 150, TAU = Math.PI * 2;

  var W = 0, H = 0, dpr = 1, ax = 0, ay = 0, bx = 0, by = 0, vertical = false, seg = MAX;
  var len = 1, mx = 1, my = 0, px = 0, py = 1, amp = 0, depth = 0, sw = 20, pitch = 24, focal = 1100, ox = 0, oy = 0, turns = 1;

  // scratch buffers, sized for the longest ribbon
  var n1 = MAX + 1;
  var cx = new Float32Array(n1), cy = new Float32Array(n1), cz = new Float32Array(n1), dz = new Float32Array(n1);
  var lit = new Float32Array(n1), gls = new Float32Array(n1), face = new Uint8Array(n1);
  var sx = new Float32Array(n1 * NS * 2), sy = new Float32Array(n1 * NS * 2);
  var ink = new Array(n1 * NS), keys = new Float32Array(MAX * NS), order = [];
  var byDepth = function (u, v) { return keys[u] - keys[v]; };
  // pointing at a row on either screen picks out its strand: the others step back
  var KIND = { text: 0, chat: 1, clip: 2, file: 3 }, hot = -1, glow = [1, 1, 1, 1];

  function measure() {
    var r = host.getBoundingClientRect(), ra = devA.getBoundingClientRect(), rb = devB.getBoundingClientRect();
    W = r.width; H = r.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.max(1, Math.round(W * dpr)), ch = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    vertical = rb.top >= ra.bottom - 6;
    var tuck = 18; // how far each end hides under its device
    if (vertical) {
      ax = ra.left + ra.width / 2 - r.left; ay = ra.bottom - r.top - tuck;
      bx = rb.left + rb.width / 2 - r.left; by = rb.top - r.top + tuck;
    } else {
      ax = ra.right - r.left - tuck; ay = ra.top + ra.height / 2 - r.top;
      bx = rb.left - r.left + tuck; by = rb.top + rb.height / 2 - r.top;
    }
    var dx = bx - ax, dy = by - ay;
    len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    mx = dx / len; my = dy / len; px = -my; py = mx;
    sw = vertical ? 11 : Math.max(13, Math.min(26, len * 0.047));
    pitch = sw * 1.2;
    var band = pitch * (NS - 1) + sw;
    var room = vertical ? W / 2 - band * 0.62 : Math.min(ay, H - ay) - band * 0.62;
    // never bend tighter than the ribbon is wide, or the inner strands fold over themselves
    amp = Math.max(0, Math.min(len * 0.15, room, len * len / (54 * (band / 2 + 6))));
    turns = vertical ? 0 : 1; // a short run only sways; a long one makes one full turn
    depth = Math.min(len * 0.2, 150);
    focal = Math.max(700, len * 2.2);
    ox = (ax + bx) / 2; oy = (ay + by) / 2;
    seg = Math.max(36, Math.min(MAX, Math.round(len / 3.8)));
    order.length = 0;
    for (var q = 0; q < seg * NS; q++) order.push(q);
  }

  var LX = -0.46, LY = -0.62, LZ = 0.64; // light: up, left and towards the viewer

  function build(time, tiltX, tiltY, light) {
    var i, t, env, k;
    for (i = 0; i <= seg; i++) {
      t = i / seg;
      env = Math.sin(Math.PI * t);
      var off = amp * env * (Math.sin(TAU * t + 0.25 * Math.sin(time * 0.45)) + 0.16 * Math.sin(TAU * 1.5 * t - time * 0.6));
      cx[i] = ax + mx * len * t + px * off;
      cy[i] = ay + my * len * t + py * off;
      cz[i] = depth * env * (0.82 + 0.18 * Math.sin(time * 0.5 + t * 4));
    }
    var shade = light ? 0.6 : 0.5; // the underside of the ribbon is the same colour, in shadow
    for (i = 0; i <= seg; i++) {
      t = i / seg;
      env = Math.sin(Math.PI * t);
      var a = i > 0 ? i - 1 : i, b = i < seg ? i + 1 : i;
      var tx = cx[b] - cx[a], ty = cy[b] - cy[a], tz = cz[b] - cz[a];
      var tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // a side vector in the plane of the page and one that points at the viewer, both square to the direction of travel
      var hl = Math.sqrt(tx * tx + ty * ty) || 1;
      var d0x = ty / hl, d0y = -tx / hl;
      var n0x = -tx * tz / hl, n0y = -ty * tz / hl, n0z = hl;
      var th = TAU * turns * t * t * (3 - 2 * t) + (turns ? 0.3 : 0.62) * Math.sin(time * 0.38 + t * 3.2) * env + tiltY * 0.5 * env;
      var c = Math.cos(th), s = Math.sin(th);
      var ddx = d0x * c + n0x * s, ddy = d0y * c + n0y * s, ddz = n0z * s;
      dz[i] = ddz;
      // face normal = side × travel
      var nx = ddy * tz - ddz * ty, ny = ddz * tx - ddx * tz, nz = ddx * ty - ddy * tx;
      var vx = ox - cx[i], vy = oy - cy[i], vz = focal - cz[i];
      var vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1; vx /= vl; vy /= vl; vz /= vl;
      var front = nx * vx + ny * vy + nz * vz >= 0;
      if (!front) { nx = -nx; ny = -ny; nz = -nz; }
      face[i] = front ? 1 : 0;
      var lam = Math.max(0, nx * LX + ny * LY + nz * LZ);
      var hx = LX + vx, hy = LY + vy, hz = LZ + vz, hn = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
      var sp = Math.max(0, (nx * hx + ny * hy + nz * hz) / hn);
      lit[i] = (0.5 + 0.56 * lam) * (front ? 1 : shade);
      gls[i] = Math.pow(sp, 26) * (front ? 0.5 : 0.14);
      var spread = 1 + 0.16 * env;
      for (k = 0; k < NS; k++) {
        // both edges of this strand, in screen pixels
        var mid = (k - (NS - 1) / 2) * pitch * spread;
        for (var e = 0; e < 2; e++) {
          var o = mid + (e ? sw / 2 : -sw / 2);
          var wx = cx[i] + ddx * o, wy = cy[i] + ddy * o, wz = cz[i] + ddz * o;
          var sc = focal / (focal - wz);
          var idx = (i * NS + k) * 2 + e;
          sx[idx] = (ox + (wx - ox) * sc + tiltX * 10 * env) * dpr;
          sy[idx] = (oy + (wy - oy) * sc) * dpr;
        }
        // its colour here: lit, plus a slow glint that travels the way the data does
        var col = STRANDS[k], f = lit[i] * glow[k];
        var run = 0.5 + 0.5 * Math.cos(TAU * (t * 1.6 - time * 0.24) + k * 1.9);
        var g = Math.min(1, gls[i] + Math.pow(run, 10) * (front ? 0.2 : 0.08));
        var r = Math.min(255, col[0] * f), gr = Math.min(255, col[1] * f), bl = Math.min(255, col[2] * f);
        ink[i * NS + k] = 'rgb(' + ((r + (255 - r) * g) | 0) + ',' + ((gr + (255 - gr) * g) | 0) + ',' + ((bl + (255 - bl) * g) | 0) + ')';
      }
    }
    for (i = 0; i < seg; i++) for (k = 0; k < NS; k++) {
      keys[i * NS + k] = (cz[i] + cz[i + 1]) * 0.5 + (dz[i] + dz[i + 1]) * 0.5 * (k - (NS - 1) / 2) * pitch;
    }
    order.sort(byDepth);
  }

  function draw(reach) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var last = reach * seg, OVER = 0.25;
    for (var n = 0; n < order.length; n++) {
      var id = order[n], i = (id / NS) | 0, k = id - i * NS;
      if (i >= last) continue;
      var p0 = (i * NS + k) * 2, p1 = p0 + NS * 2;
      // each piece runs a little past its end, so no hairline shows between it and the next
      var ex = sx[p1] + (sx[p1] - sx[p0]) * OVER, ey = sy[p1] + (sy[p1] - sy[p0]) * OVER;
      var fx = sx[p1 + 1] + (sx[p1 + 1] - sx[p0 + 1]) * OVER, fy = sy[p1 + 1] + (sy[p1 + 1] - sy[p0 + 1]) * OVER;
      var c0 = ink[i * NS + k], c1 = face[i] === face[i + 1] ? ink[(i + 1) * NS + k] : c0;
      var fill = c0;
      if (c0 !== c1) { // shade along the strand, so the surface reads as one smooth sheet
        fill = ctx.createLinearGradient((sx[p0] + sx[p0 + 1]) / 2, (sy[p0] + sy[p0 + 1]) / 2, (ex + fx) / 2, (ey + fy) / 2);
        fill.addColorStop(0, c0); fill.addColorStop(1 / (1 + OVER), c1);
      }
      ctx.globalAlpha = Math.min(1, (last - i) / 5); // the leading end fades in while the ribbon is still reaching across
      ctx.beginPath();
      ctx.moveTo(sx[p0], sy[p0]); ctx.lineTo(ex, ey); ctx.lineTo(fx, fy); ctx.lineTo(sx[p0 + 1], sy[p0 + 1]);
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* The transfer on the two screens. Small things land first, the film takes the whole run. */
  var rows = [].slice.call(host.querySelectorAll('[data-land]'));
  var sizeEl = host.querySelector('[data-size]'), pctEl = host.querySelector('[data-pct]');
  var TOTAL = 18.6, RUN = 6400, HOLD = 3400, GAP = 700;
  var shownSize = '', shownPhase = '';
  function play(ms) {
    var at = ms % (RUN + HOLD + GAP);
    if (at < RUN) paint(at / RUN, 'run'); else if (at < RUN + HOLD) paint(1, 'done'); else paint(0, 'wait');
  }
  function paint(p, phase) {
    var eased = p < 1 ? 1 - Math.pow(1 - p, 1.6) * (1 - p * 0.2) : 1; // quick start, steady finish
    host.style.setProperty('--p', eased.toFixed(4));
    if (phase !== shownPhase) { shownPhase = phase; host.setAttribute('data-phase', phase); }
    for (var n = 0; n < rows.length; n++) rows[n].classList.toggle('in', phase !== 'wait' && eased + 0.0005 >= Number(rows[n].getAttribute('data-land')));
    var size = (TOTAL * eased).toFixed(1);
    if (size !== shownSize) {
      shownSize = size;
      if (sizeEl) sizeEl.textContent = size + ' / ' + TOTAL.toFixed(1) + ' GB';
      if (pctEl) pctEl.textContent = Math.round(eased * 100) + '%';
    }
  }

  var isLight = function () { return root.getAttribute('data-theme') === 'light'; };
  var start = 0, visible = true, tx = 0, ty = 0, gx = 0, gy = 0, raf = 0;
  function tick(now) {
    raf = 0;
    if (!start) start = now;
    var ms = now - start, reach = Math.min(1, ms / 1500);
    tx += (gx - tx) * 0.06; ty += (gy - ty) * 0.06;
    for (var k = 0; k < NS; k++) glow[k] += ((hot < 0 || hot === k ? 1 : 0.22) - glow[k]) * 0.14;
    build(ms / 1000, tx, ty, isLight());
    draw(1 - Math.pow(1 - reach, 3));
    play(Math.max(0, ms - 1100));
    go();
  }
  function go() { if (!raf && visible) raf = requestAnimationFrame(tick); }
  function frame() { // one finished picture: the whole ribbon, the transfer complete
    measure(); build(2.4, 0, 0, isLight()); draw(1); paint(1, 'done');
  }

  measure();
  host.classList.add('live');
  if (still) {
    frame();
    addEventListener('resize', frame);
    new MutationObserver(frame).observe(root, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(frame);
    return;
  }
  var again = function () { measure(); go(); };
  addEventListener('resize', again);
  if ('ResizeObserver' in window) { var ro = new ResizeObserver(again); ro.observe(host); ro.observe(devA); ro.observe(devB); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; go(); }, { rootMargin: '80px' }).observe(host);
  host.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var r = host.getBoundingClientRect();
    gx = ((e.clientX - r.left) / r.width - 0.5) * 2; gy = ((e.clientY - r.top) / r.height - 0.5) * 2;
  });
  host.addEventListener('pointerleave', function () { gx = 0; gy = 0; hot = -1; });
  host.addEventListener('pointerover', function (e) {
    var li = e.target.closest ? e.target.closest('.ui-list li') : null, kind = li ? (/k-(\w+)/.exec(li.className) || [])[1] : null;
    hot = kind in KIND ? KIND[kind] : -1;
  });
  go();
})();
