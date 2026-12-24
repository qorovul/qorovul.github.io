/* Real 3D world globe (d3-geo orthographic + Natural Earth 1:50m countries).
   Red rockets carrying masked caller numbers fall toward the planet; the green shield over
   Uzbekistan stops the ones aimed at it, the rest hit. Needs window.d3 (d3-array + d3-geo) and window.topojson. */
(function () {
  var Q = window.QK;
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var HOME = [64.6, 41.4]; // lon, lat
  var CA = ['UZ', 'KZ', 'KG', 'TJ', 'TM'];
  var NUMBERS = ['+7 9xx xxx-xx-xx', '+7 7xx xxx-xx-xx', '+99x xx xxx-xx-xx', '+9xx xxx xxx xxx', '+7 xxx xxx-xx-xx', '+90 5xx xxx xx xx', '+9xx xx xxx xx xx', '+7 8xx xxx-xx-xx'];

  function vec(lon, lat, r) {
    var la = lat * D2R, lo = lon * D2R;
    return [r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo)];
  }
  function toLL(v) {
    var r = Math.hypot(v[0], v[1], v[2]) || 1;
    return { lon: Math.atan2(v[0], v[2]) * R2D, lat: Math.asin(v[1] / r) * R2D, r: r };
  }
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function scale(v, s) { return [v[0] * s, v[1] * s, v[2] * s]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function bez(a, b, c, t) {
    var u = 1 - t;
    return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], u * u * a[2] + 2 * u * t * b[2] + t * t * c[2]];
  }

  Q.globe = function (canvas, opts) {
    opts = opts || {};
    var d3 = window.d3;
    if (!d3 || !d3.geoOrthographic) return null;
    var ctx = canvas.getContext('2d');
    var reduced = Q.reduced();
    var small = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
    var proj = d3.geoOrthographic().clipAngle(90).precision(0);
    var path = d3.geoPath(proj, ctx);
    // the map is drawn on its own layer and only redrawn when the rotation has moved
    var layer = document.createElement('canvas'), lctx = layer.getContext('2d'), lpath = d3.geoPath(proj, lctx);
    var layerKey = '';
    var sphere = { type: 'Sphere' }, grat = d3.geoGraticule10();
    var shieldIn = d3.geoCircle().center(HOME).radius(8)(), shieldOut = d3.geoCircle().center(HOME).radius(12)();
    var world = null; // { land, borders, ca, uz, list }
    var W = 0, H = 0, dpr = 1, R = 0, cx = 0, cy = 0;
    var phase = 0, userL = 0, userP = 0, scrollL = 0, lam = 0, phi = 0, rotFn = null;
    var colors = {}, colorsAt = 0;
    var rockets = [], bursts = [], nextSpawn = 0, last = 0, running = false, visible = true, raf = 0, frozen = false;
    var drag = null, moved = false, tip = opts.tip || null;
    var stars = [];
    for (var si = 0, seed = 7; si < 90; si++) {
      seed = (seed * 9301 + 49297) % 233280; var sx = seed / 233280;
      seed = (seed * 9301 + 49297) % 233280; var sy = seed / 233280;
      seed = (seed * 9301 + 49297) % 233280;
      if (Math.hypot(sx - 0.5, sy - 0.5) > 0.42) stars.push([sx, sy, 0.15 + 0.45 * seed / 233280]);
    }

    // The 1:50m coastline has far more points than this globe has pixels, and it is projected again on every turn.
    // Dropping the points that move the line by less than half a pixel leaves the picture the same.
    function slim(topo, tol) {
      var k = topo.transform ? topo.transform.scale : [1, 1], o = topo.transform ? topo.transform.translate : [0, 0];
      var arcs = topo.arcs.map(function (arc) {
        var x = 0, y = 0, pts = arc.map(function (d) { if (!topo.transform) return [d[0], d[1]]; x += d[0]; y += d[1]; return [x * k[0] + o[0], y * k[1] + o[1]]; });
        var n = pts.length, keep = new Uint8Array(n), stack = [];
        keep[0] = keep[n - 1] = 1;
        if (n > 4 && pts[0][0] === pts[n - 1][0] && pts[0][1] === pts[n - 1][1]) { // a closed ring is split first, so it stays a ring
          var a = Math.round(n / 3), b = Math.round(2 * n / 3); keep[a] = keep[b] = 1; stack.push([0, a], [a, b], [b, n - 1]);
        } else stack.push([0, n - 1]);
        while (stack.length) {
          var s = stack.pop(), p = pts[s[0]], q = pts[s[1]], c = Math.cos((p[1] + q[1]) * D2R / 2), far = 0, at = -1;
          var dx = (q[0] - p[0]) * c, dy = q[1] - p[1], len = Math.hypot(dx, dy);
          for (var i = s[0] + 1; i < s[1]; i++) {
            var ex = (pts[i][0] - p[0]) * c, ey = pts[i][1] - p[1], dist = len ? Math.abs(ex * dy - ey * dx) / len : Math.hypot(ex, ey);
            if (dist > far) { far = dist; at = i; }
          }
          if (far > tol) { keep[at] = 1; stack.push([s[0], at], [at, s[1]]); }
        }
        return pts.filter(function (_, i) { return keep[i]; });
      });
      return { type: 'Topology', objects: topo.objects, arcs: arcs };
    }
    // islands smaller than a pixel only cost time
    function drop(multi, size) {
      multi.coordinates = multi.coordinates.filter(function (poly) {
        var r = poly[0], x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        r.forEach(function (v) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); });
        return r.length > 3 && Math.max(x1 - x0, y1 - y0) > size;
      });
      return multi;
    }
    function readColors() {
      var cs = getComputedStyle(canvas);
      var g = function (n, d) { return (cs.getPropertyValue(n) || d).trim(); };
      colors = { ocean: g('--card', '#171b22'), land: g('--line', '#2a313d'), border: g('--bg', '#0e1116'), grid: g('--line', '#2a313d'),
        dot: g('--muted', '#9aa4b2'), green: g('--green-ink', '#3ddc97'), fill: g('--green', '#3ddc97'), soft: g('--green-soft', 'rgba(61,220,151,.12)'),
        glow: g('--glow', 'rgba(61,220,151,.35)'), attack: g('--attack', '#ff3b3b'), ink: g('--ink', '#f2f4f7') };
    }
    function resize() {
      var rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round(rect.width * dpr)); H = Math.max(1, Math.round(rect.height * dpr));
      canvas.width = W; canvas.height = H; layer.width = W; layer.height = H; layerKey = '';
      R = Math.min(W, H) * 0.4; cx = W / 2; cy = H / 2;
      proj.translate([cx, cy]).scale(R);
    }
    function setRotation() {
      lam = Math.round((-HOME[0] + userL + scrollL + Math.sin(phase) * 38) * 5) / 5; // 0.2° steps: the map layer is reused between steps
      phi = Math.max(-70, Math.min(10, -26 + userP));
      proj.rotate([lam, phi]);
      rotFn = d3.geoRotation([lam, phi]);
    }
    // screen position + depth of a 3D point (unit-sphere coordinates, may be above the surface)
    function place(v) {
      var ll = toLL(v), rot = rotFn([ll.lon, ll.lat]);
      var z = Math.cos(rot[1] * D2R) * Math.cos(rot[0] * D2R);
      var x = Math.cos(rot[1] * D2R) * Math.sin(rot[0] * D2R), y = Math.sin(rot[1] * D2R);
      return { x: cx + x * R * ll.r, y: cy - y * R * ll.r, z: z, r: ll.r };
    }
    function hidden(p) { return p.z < 0 && Math.hypot(p.x - cx, p.y - cy) < R; }

    function spawn(t) {
      // rockets only ever come down on land: random points on the visible side are tested against the coastline
      var toHome = Math.random() < 0.6 || !world, target = null;
      if (!toHome) {
        var c = [-lam, -phi];
        for (var k = 0; k < 30 && !target; k++) {
          var cand = [c[0] + (Math.random() - 0.5) * 130, Math.max(-55, Math.min(72, c[1] + (Math.random() - 0.5) * 110))];
          if (d3.geoDistance(cand, c) < 1.15 && d3.geoDistance(cand, HOME) > 0.25 && d3.geoContains(world.land, cand)) target = cand;
        }
        if (!target) toHome = true;
      }
      if (toHome) target = [HOME[0] + (Math.random() - 0.5) * 9, HOME[1] + (Math.random() - 0.5) * 6];
      var tv = vec(target[0], target[1], 1);
      var side = norm([Math.random() - 0.5, Math.random() * 0.6 + 0.3, Math.random() - 0.5]);
      var start = scale(norm(add(tv, scale(side, 1.5))), 1.95);
      var end = scale(tv, toHome ? 1.11 : 1.0);
      rockets.push({ a: start, b: scale(norm(add(start, end)), 1.6), c: end, t0: t, dur: 1600 + Math.random() * 900, home: toHome,
        num: NUMBERS[(Math.random() * NUMBERS.length) | 0], trail: [] });
    }

    function countryName(f) {
      return f.properties[Q.lang] || f.properties.en;
    }

    function drawMap(c, p) {
      c.clearRect(0, 0, W, H);
      var g = c.createRadialGradient(cx, cy, R * 0.92, cx, cy, Math.min(W, H) * 0.49);
      g.addColorStop(0, colors.glow); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = 0.6; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      var light = isLight();
      if (!light) {
        c.fillStyle = colors.dot;
        for (var s = 0; s < stars.length; s++) { var st = stars[s]; c.globalAlpha = st[2]; c.fillRect(st[0] * W, st[1] * H, dpr * 1.2, dpr * 1.2); }
        c.globalAlpha = 1;
      }
      c.beginPath(); p(sphere); c.fillStyle = colors.ocean; c.fill();
      c.fillStyle = light ? 'rgba(58,85,214,0.07)' : 'rgba(108,140,255,0.07)'; c.fill();
      c.beginPath(); p(grat); c.strokeStyle = colors.grid; c.lineWidth = 0.7 * dpr; c.globalAlpha = 0.7; c.stroke(); c.globalAlpha = 1;
      if (world) {
        c.beginPath(); p(world.land); c.fillStyle = colors.land; c.fill();
        c.beginPath(); p(world.borders); c.strokeStyle = colors.border; c.lineWidth = 0.8 * dpr; c.stroke();
        c.beginPath(); p(world.ca); c.fillStyle = colors.soft; c.fill();
        c.beginPath(); p(world.uz); c.globalAlpha = 0.45; c.fillStyle = colors.fill; c.fill(); c.globalAlpha = 1;
        c.strokeStyle = colors.green; c.lineWidth = 1.4 * dpr; c.stroke();
      }
      // sunlight from the upper left, darker limb, a thin atmosphere inside the rim
      c.save(); c.beginPath(); p(sphere); c.clip();
      var lg = c.createRadialGradient(cx - R * 0.45, cy - R * 0.5, R * 0.05, cx - R * 0.15, cy - R * 0.15, R * 1.35);
      if (light) { lg.addColorStop(0, 'rgba(255,255,255,0.55)'); lg.addColorStop(0.4, 'rgba(255,255,255,0)'); lg.addColorStop(0.8, 'rgba(10,30,50,0.10)'); lg.addColorStop(1, 'rgba(10,30,50,0.24)'); }
      else { lg.addColorStop(0, 'rgba(255,255,255,0.16)'); lg.addColorStop(0.35, 'rgba(255,255,255,0.03)'); lg.addColorStop(0.75, 'rgba(0,0,0,0.22)'); lg.addColorStop(1, 'rgba(0,0,0,0.55)'); }
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
      var rg = c.createRadialGradient(cx, cy, R * 0.8, cx, cy, R);
      rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, colors.glow);
      c.fillStyle = rg; c.fillRect(0, 0, W, H);
      c.restore();
      c.beginPath(); p(sphere); c.strokeStyle = colors.green; c.globalAlpha = 0.55; c.lineWidth = 1.2 * dpr; c.stroke(); c.globalAlpha = 1;
    }
    function isLight() {
      var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(colors.ocean || '');
      return m ? (parseInt(m[1], 16) + parseInt(m[2], 16) + parseInt(m[3], 16)) / 3 > 140 : false;
    }

    function draw(t) {
      if (t - colorsAt > 600) { readColors(); colorsAt = t; }
      setRotation();
      var key = lam + ',' + phi.toFixed(1) + ',' + W + ',' + colors.ocean + (world ? 1 : 0);
      if (key !== layerKey) { drawMap(lctx, lpath); layerKey = key; }
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(layer, 0, 0);
      // shield over Uzbekistan
      var pulse = reduced ? 0.6 : 0.5 + 0.5 * Math.sin(t / 520);
      ctx.beginPath(); path(shieldOut); ctx.setLineDash([3 * dpr, 4 * dpr]); ctx.strokeStyle = colors.green; ctx.globalAlpha = 0.35 + 0.3 * pulse; ctx.lineWidth = 1 * dpr; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); path(shieldIn); ctx.globalAlpha = 0.55 + 0.4 * pulse; ctx.lineWidth = 1.6 * dpr; ctx.stroke(); ctx.globalAlpha = 1;
      var hp = place(vec(HOME[0], HOME[1], 1));
      if (hp.z > 0.25 && opts.label) {
        ctx.font = '500 ' + 11 * dpr + 'px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = colors.green; ctx.textBaseline = 'middle';
        var right = hp.x > W * 0.62; ctx.textAlign = right ? 'right' : 'left';
        ctx.fillText(opts.label().toUpperCase(), hp.x + (right ? -18 : 18) * dpr, hp.y - 20 * dpr);
        ctx.textAlign = 'left';
      }
      // rockets with masked caller numbers
      ctx.font = '500 ' + 11 * dpr + 'px "JetBrains Mono", ui-monospace, monospace';
      for (var r = rockets.length - 1; r >= 0; r--) {
        var m = rockets[r];
        var k = Math.min(1, (t - m.t0) / m.dur);
        var e = k * k * (1.6 - 0.6 * k);
        var pos = bez(m.a, m.b, m.c, e);
        if (!frozen) { m.trail.push(pos); if (m.trail.length > 22) m.trail.shift(); }
        var pp = place(pos);
        for (var j = 1; j < m.trail.length; j++) {
          var p0 = place(m.trail[j - 1]), p1 = place(m.trail[j]);
          if (hidden(p1)) continue;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = colors.attack; ctx.globalAlpha = (j / m.trail.length) * 0.85;
          ctx.lineWidth = (0.6 + 2.4 * (j / m.trail.length)) * dpr; ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (!hidden(pp)) {
          var hr = 3.4 * dpr;
          var hg = ctx.createRadialGradient(pp.x, pp.y, 0, pp.x, pp.y, hr * 4);
          hg.addColorStop(0, colors.attack); hg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = hg; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(pp.x, pp.y, hr * 4, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1; ctx.fillStyle = colors.attack; ctx.beginPath(); ctx.arc(pp.x, pp.y, hr, 0, Math.PI * 2); ctx.fill();
          if (k < 0.85) {
            var flip = pp.x > W * 0.6;
            ctx.textAlign = flip ? 'right' : 'left'; ctx.lineJoin = 'round';
            ctx.globalAlpha = 0.95 * (1 - k * 0.6);
            ctx.lineWidth = 3 * dpr; ctx.strokeStyle = colors.border; ctx.strokeText(m.num, pp.x + (flip ? -10 : 10) * dpr, pp.y - 10 * dpr);
            ctx.fillStyle = colors.attack; ctx.fillText(m.num, pp.x + (flip ? -10 : 10) * dpr, pp.y - 10 * dpr);
            ctx.globalAlpha = 1; ctx.textAlign = 'left';
          }
        }
        if (k >= 1 && !frozen) {
          bursts.push({ p: m.c, t0: t, home: m.home });
          rockets.splice(r, 1);
        }
      }
      for (var b = bursts.length - 1; b >= 0; b--) {
        var bu = bursts[b], age = (t - bu.t0) / 900;
        if (age >= 1) { bursts.splice(b, 1); continue; }
        var bp = place(bu.p);
        if (hidden(bp)) continue;
        ctx.globalAlpha = 1 - age; ctx.strokeStyle = bu.home ? colors.green : colors.attack; ctx.lineWidth = 2 * dpr;
        ctx.beginPath(); ctx.arc(bp.x, bp.y, (4 + 26 * age) * dpr, 0, Math.PI * 2); ctx.stroke();
        if (bu.home) { ctx.beginPath(); ctx.arc(bp.x, bp.y, (2 + 12 * age) * dpr, 0, Math.PI * 2); ctx.stroke(); }
        else { ctx.fillStyle = colors.attack; ctx.globalAlpha = (1 - age) * 0.5; ctx.beginPath(); ctx.arc(bp.x, bp.y, 3 * dpr, 0, Math.PI * 2); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
    }

    var minStep = small ? 1000 / 40 : 0;
    function frame(t) {
      raf = 0;
      if (!running) return;
      if (minStep && last && t - last < minStep) { raf = requestAnimationFrame(frame); return; }
      var dt = last ? Math.min(50, t - last) : 16; last = t;
      if (!drag) phase += dt * 0.00016;
      if (t > nextSpawn && rockets.length < (small ? 5 : 8)) { spawn(t); nextSpawn = t + 450 + Math.random() * 700; }
      draw(t);
      raf = requestAnimationFrame(frame);
    }
    var paused = false; // the page has scrolled past the globe while it is still on screen behind other content
    function start() { if (running || reduced || paused) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
    var stillT = 10000;
    function still() {
      readColors(); setRotation();
      if (!frozen) {
        rockets = []; spawn(stillT); spawn(stillT); spawn(stillT); rockets[0].home = true;
        rockets.forEach(function (m) { m.t0 = stillT - m.dur * 0.55; for (var s = 0; s <= 18; s++) m.trail.push(bez(m.a, m.b, m.c, 0.15 + 0.24 * s / 18)); });
        frozen = true;
      }
      draw(stillT);
    }

    resize(); readColors();
    if (reduced) still(); else start();

    // map data
    if (opts.world && window.topojson) {
      var use = function (topo) {
        var obj = topo.objects.countries, tj = window.topojson;
        var feats = tj.feature(topo, obj).features;
        var lite = slim(topo, 0.12);
        world = {
          land: drop(tj.merge(lite, obj.geometries), 0.4),
          borders: tj.mesh(lite, obj, function (a, b) { return a !== b; }),
          ca: tj.merge(lite, obj.geometries.filter(function (g) { return CA.indexOf(g.properties.a) >= 0; })),
          uz: feats.filter(function (f) { return f.properties.a === 'UZ'; })[0],
          list: feats.map(function (f) { return { f: f, b: d3.geoBounds(f) }; })
        };
        if (reduced) still();
      };
      if (typeof opts.world === 'object') use(opts.world);
      else fetch(opts.world).then(function (r) { return r.json(); }).then(use).catch(function () {});
    }

    window.addEventListener('resize', function () { resize(); if (reduced) still(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible && !document.hidden) start(); else stop(); }, { threshold: 0.05 }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (visible) start(); });

    // which country is under the pointer
    function pick(e) {
      if (!world || !tip) return;
      var rect = canvas.getBoundingClientRect();
      var x = (e.clientX - rect.left) * dpr, y = (e.clientY - rect.top) * dpr;
      if (Math.hypot(x - cx, y - cy) > R) { tip.hidden = true; return; }
      var ll = proj.invert([x, y]);
      var hit = null;
      for (var i = 0; i < world.list.length && !hit; i++) {
        var it = world.list[i], bb = it.b;
        var inLon = bb[0][0] <= bb[1][0] ? (ll[0] >= bb[0][0] && ll[0] <= bb[1][0]) : (ll[0] >= bb[0][0] || ll[0] <= bb[1][0]);
        if (inLon && ll[1] >= bb[0][1] && ll[1] <= bb[1][1] && d3.geoContains(it.f, ll)) hit = it.f;
      }
      if (!hit) { tip.hidden = true; return; }
      tip.textContent = countryName(hit);
      tip.style.left = (e.clientX - rect.left) + 'px'; tip.style.top = (e.clientY - rect.top) + 'px';
      tip.hidden = false;
    }
    var lastPick = 0;
    canvas.addEventListener('pointermove', function (e) {
      if (drag) {
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) moved = true;
        userL = drag.l + (e.clientX - drag.x) * 0.3;
        userP = drag.p - (e.clientY - drag.y) * 0.2;
        if (tip) tip.hidden = true;
        if (reduced) still();
        return;
      }
      if (e.pointerType === 'mouse' && e.timeStamp - lastPick > 60) { lastPick = e.timeStamp; pick(e); }
    });
    canvas.addEventListener('pointerleave', function () { if (tip) tip.hidden = true; });
    canvas.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, l: userL, p: userP }; moved = false; canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-drag'); });
    var end = function (e) { if (drag && !moved && e && e.type === 'pointerup') pick(e); drag = null; canvas.classList.remove('is-drag'); };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);

    return { start: start, stop: stop, pause: function (on) { if (on === paused) return; paused = on; if (on) stop(); else if (visible && !document.hidden) start(); }, redraw: function () { readColors(); layerKey = ''; if (reduced) still(); },
      targets: function () { return rockets.map(function (m) { var ll = toLL(m.c); return { lon: ll.lon, lat: ll.lat, home: m.home }; }); },
      setScroll: function (y) { scrollL = y * 0.06; if (reduced) still(); } };
  };
})();
