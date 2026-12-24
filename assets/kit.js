(function () {
  var Q = (window.QK = {});
  var LS = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  };
  var mq = function (q) { return window.matchMedia ? window.matchMedia(q) : { matches: false }; };
  var reduceMq = mq('(prefers-reduced-motion: reduce)');
  var fineMq = mq('(hover: hover) and (pointer: fine)');
  Q.reduced = function () { return false; /* animations always on, whatever the system setting */ };

  /* ---------- Sound (Web Audio, no files; off until the visitor turns it on) ---------- */
  var ctx = null, soundOn = false, lastBlip = 0;
  function ac() {
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, t0, dur, type, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  Q.blip = function (kind) {
    if (!soundOn || !ac()) return;
    var now = performance.now();
    if (now - lastBlip < 70) return;
    lastBlip = now;
    var t = ctx.currentTime;
    if (kind === 'press') tone(660, t, 0.09, 'sine', 0.06);
    else tone(1180, t, 0.05, 'sine', 0.022);
  };
  Q.chime = function () {
    if (!soundOn || !ac()) return;
    var t = ctx.currentTime + 0.02;
    [784, 988, 1319].forEach(function (f, i) { tone(f, t + i * 0.11, 0.9, 'triangle', 0.05); });
  };
  Q.setSound = function (on, scope) {
    soundOn = on;
    if (on) ac();
    (scope || document).querySelectorAll('[data-q-sound]').forEach(function (b) { b.setAttribute('aria-pressed', String(on)); });
    if (on) Q.blip('press');
  };
  Q.bindSounds = function (scope) {
    scope.querySelectorAll('.q-btn, .q-icon-btn, .q-seg button, .q-tilt, [data-blip]').forEach(function (el) {
      el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') Q.blip('hover'); });
      el.addEventListener('click', function () { Q.blip('press'); });
    });
    scope.querySelectorAll('[data-q-sound]').forEach(function (b) {
      b.addEventListener('click', function () { Q.setSound(!soundOn, scope); });
    });
  };

  Q.soundIsOn = function () { return soundOn; };
  /* ---------- Film sound: synthesised layers and events, driven by scroll progress (silent when scrolling stops) ---------- */
  Q.storySound = function () {
    var A = null, idle = 0, master, noiseBuf, layers = {}, lastP = -1, lastT = 0, act = 0, lastScore = 0, lastTick = 0, fired = {};
    function init() {
      if (A || !soundOn || !ac()) return !!A;
      A = ctx;
      var comp = A.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(A.destination);
      master = A.createGain(); master.gain.value = 0.9; master.connect(comp);
      noiseBuf = A.createBuffer(1, A.sampleRate * 2, A.sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // continuous beds: night air, cable hum, data-hall fans, the call's own tone
      layers.air = bed('bandpass', 520, 0.7, null);
      layers.hum = bed('lowpass', 180, 1, [55, 'sawtooth', 110, 'sine']);
      layers.fans = bed('bandpass', 1400, 0.4, [120, 'triangle']);
      layers.call = bed(null, 0, 0, [330, 'sine', 333, 'sine']);
      return true;
    }
    function bed(ftype, freq, q, oscs) {
      var g = A.createGain(); g.gain.value = 0; g.connect(master);
      var out = { g: g, osc: [] };
      if (ftype) {
        var n = A.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
        var f = A.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
        var ng = A.createGain(); ng.gain.value = oscs ? 0.25 : 1;
        n.connect(f); f.connect(ng); ng.connect(g); n.start(); out.f = f;
      }
      if (oscs) for (var i = 0; i < oscs.length; i += 2) {
        var o = A.createOscillator(); o.type = oscs[i + 1]; o.frequency.value = oscs[i];
        var og = A.createGain(); og.gain.value = 0.5 / (i / 2 + 1); o.connect(og); og.connect(g); o.start(); out.osc.push(o);
      }
      return out;
    }
    function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
    function noise(t, dur, type, f0, f1, peak, q) {
      var n = A.createBufferSource(); n.buffer = noiseBuf;
      var f = A.createBiquadFilter(); f.type = type; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var g = A.createGain(); env(g, t, Math.min(0.08, dur / 4), peak, dur);
      n.connect(f); f.connect(g); g.connect(master); n.start(t); n.stop(t + dur + 0.05);
    }
    function sweep(t, dur, f0, f1, type, peak) {
      var o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var g = A.createGain(); env(g, t, 0.02, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    }
    var EV = {
      fall: function (t) { noise(t, 1.4, 'bandpass', 3200, 380, 0.22, 2); sweep(t, 1.3, 900, 260, 'sine', 0.04); },
      radome: function (t) { sweep(t, 0.25, 140, 60, 'sine', 0.25); noise(t, 0.12, 'highpass', 3000, 2000, 0.08); },
      select: function (t) { sweep(t, 0.09, 1320, 1320, 'square', 0.03); },
      caught: function (t) { sweep(t, 0.16, 660, 660, 'square', 0.05); sweep(t + 0.18, 0.22, 440, 440, 'square', 0.05); },
      plug: function (t) { noise(t, 0.05, 'highpass', 5000, 4000, 0.12); sweep(t, 0.12, 300, 120, 'sine', 0.12); },
      dive: function (t) { noise(t, 0.9, 'bandpass', 400, 2400, 0.16, 1.5); },
      surface: function (t) { noise(t, 0.8, 'bandpass', 2400, 500, 0.12, 1.5); },
      odf: function (t) { noise(t, 0.04, 'highpass', 6000, 5000, 0.1); },
      sfp: function (t) { noise(t, 0.04, 'highpass', 6000, 5000, 0.1); sweep(t + 0.06, 0.08, 1760, 1760, 'sine', 0.05); },
      alarm: function (t) { for (var i = 0; i < 3; i++) sweep(t + i * 0.22, 0.16, 880, 700, 'square', 0.045); },
      launch: function (t) { sweep(t, 1.1, 180, 1400, 'sawtooth', 0.05); noise(t, 1.1, 'bandpass', 300, 3000, 0.14, 1.2); },
      exit: function (t) { noise(t, 0.7, 'lowpass', 900, 200, 0.18); },
      impact: function (t) {
        sweep(t, 0.6, 90, 35, 'sine', 0.45); noise(t, 0.5, 'highpass', 2500, 1200, 0.3);
        for (var i = 0; i < 9; i++) sweep(t + 0.03 + Math.random() * 0.4, 0.25 + Math.random() * 0.3, 2400 + Math.random() * 3200, 1800 + Math.random() * 2000, 'sine', 0.025);
      },
      safe: function () { Q.chime(); }
    };
    var MARKS = [[0.03, 'fall'], [0.098, 'radome'], [0.143, 'select'], [0.15, 'caught'], [0.191, 'plug'], [0.197, 'dive'], [0.30, 'surface'],
      [0.438, 'odf'], [0.452, 'sfp'], [0.54, 'alarm'], [0.545, 'launch'], [0.645, 'exit'], [0.84, 'impact'], [0.955, 'safe']];
    function lvl(layer, v, freq) {
      var t = A.currentTime; layer.g.gain.setTargetAtTime(v, t, 0.08);
      if (freq && layer.osc[0]) layer.osc.forEach(function (o, i) { o.frequency.setTargetAtTime(freq * (i ? 1.01 : 1), t, 0.1); });
    }
    function inR(p, a, b) { return p >= a && p < b ? 1 : 0; }
    return {
      update: function (p, info) {
        if (!soundOn) { if (A) for (var k in layers) layers[k].g.gain.setTargetAtTime(0, A.currentTime, 0.05); lastP = p; return; }
        if (!init()) return;
        var now = performance.now(), dt = Math.max(16, now - lastT); lastT = now;
        var v = lastP < 0 ? 0 : Math.abs(p - lastP) / dt * 1000; // progress per second
        act = Math.min(1, act * 0.7 + Math.min(1, v * 12) * 0.3);
        var t = A.currentTime;
        if (lastP >= 0 && p > lastP && p - lastP < 0.08) {
          MARKS.forEach(function (m) { if (lastP < m[0] && p >= m[0] && !(fired[m[1]] > now - 400)) { fired[m[1]] = now; EV[m[1]](t + 0.01); } });
          if (p > 0.105 && p < 0.148 && now - lastTick > 45) { lastTick = now; sweep(t, 0.025, 2600 + Math.random() * 600, 2400, 'square', 0.012); }
          if (info && info.hud && info.score >= lastScore + 6) { lastScore = info.score; sweep(t, 0.06, 500 + info.score * 9, 500 + info.score * 9, 'sine', 0.035); }
        }
        if (!info || !info.hud) lastScore = 0;
        var outside = 1 - inR(p, 0.105, 0.197) - inR(p, 0.392, 0.545);
        lvl(layers.air, (0.04 + 0.08 * act) * Math.max(0, outside));
        lvl(layers.hum, 0.16 * act * (inR(p, 0.197, 0.30) + 0.5 * inR(p, 0.105, 0.197)), 55 + (p - 0.197) * 120);
        lvl(layers.fans, (0.05 + 0.1 * act) * inR(p, 0.392, 0.545));
        var callOn = p > 0.03 && p < 0.84 && !(p > 0.46 && p < 0.62);
        lvl(layers.call, 0.03 * act * (callOn ? 1 : 0), 280 + 200 * Math.min(1, p / 0.84));
        lastP = p;
        clearTimeout(idle); idle = setTimeout(function () { act = 0; if (A) for (var k in layers) layers[k].g.gain.setTargetAtTime(0, A.currentTime, 0.25); }, 180);
      },
      stop: function () { if (A) for (var k in layers) layers[k].g.gain.setTargetAtTime(0, A.currentTime, 0.1); }
    };
  };

  /* ---------- Theme (dark first; saved per visitor) ---------- */
  Q.initTheme = function (root) {
    var t = LS.get('qorovul.theme') || root.getAttribute('data-theme') || document.documentElement.getAttribute('data-theme') || 'dark';
    function apply(v) {
      root.setAttribute('data-theme', v);
      root.style.colorScheme = v;
      if (!root.classList.contains('is-framed')) document.documentElement.setAttribute('data-theme', v);
      root.querySelectorAll('[data-q-theme]').forEach(function (b) { b.classList.toggle('is-light', v === 'light'); });
    }
    apply(t === 'light' ? 'light' : 'dark');
    root.querySelectorAll('[data-q-theme]').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        apply(next);
        LS.set('qorovul.theme', next);
      });
    });
  };

  /* ---------- Language (RU / UZ / EN; saved per visitor) ---------- */
  var langFns = [];
  Q.lang = 'uz';
  Q.onLang = function (fn) { langFns.push(fn); };
  Q.t = function (k) {
    var d = window.QI18N || {};
    var v = (d[Q.lang] || {})[k];
    if (v == null) v = (d.uz || {})[k];
    return v == null ? k : v;
  };
  Q.setLang = function (l, root) {
    if (!window.QI18N || !window.QI18N[l]) l = 'uz';
    Q.lang = l;
    root.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = Q.t(el.getAttribute('data-i18n')); });
    root.querySelectorAll('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', Q.t(el.getAttribute('data-i18n-aria'))); });
    root.querySelectorAll('[data-q-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-q-lang') === l)); });
    root.setAttribute('lang', l);
    document.documentElement.setAttribute('lang', l);
    if (root.hasAttribute('data-q-title')) document.title = Q.t('meta.title');
    langFns.forEach(function (fn) { fn(l); });
  };
  Q.initLang = function (root) {
    var l = LS.get('qorovul.lang') || root.getAttribute('data-lang') || 'uz';
    Q.setLang(l, root);
    root.querySelectorAll('[data-q-lang]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-q-lang');
        LS.set('qorovul.lang', v);
        Q.setLang(v, root);
      });
    });
  };

  /* ---------- Numbers ---------- */
  Q.fmt = function (v, dec) {
    var s = v.toFixed(dec || 0).split('.');
    var sep = Q.lang === 'en' ? ',' : ' ';
    var int = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    return s[1] ? int + (Q.lang === 'en' ? '.' : ',') + s[1] : int;
  };
  function countTo(el) {
    var target = parseFloat(el.getAttribute('data-count'));
    var dec = parseInt(el.getAttribute('data-dec') || '0', 10);
    var out = el.querySelector('.v');
    el._done = true;
    if (Q.reduced()) { out.textContent = Q.fmt(target, dec); return; }
    var t0 = performance.now(), dur = 1700;
    (function step(now) {
      var p = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      out.textContent = Q.fmt(target * e, dec);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  Q.counters = function (scope) {
    var els = scope.querySelectorAll('[data-count]');
    els.forEach(function (el) { el.querySelector('.v').textContent = Q.fmt(0, parseInt(el.getAttribute('data-dec') || '0', 10)); });
    Q.onLang(function () {
      els.forEach(function (el) {
        if (el._done) el.querySelector('.v').textContent = Q.fmt(parseFloat(el.getAttribute('data-count')), parseInt(el.getAttribute('data-dec') || '0', 10));
      });
    });
    if (!('IntersectionObserver' in window)) { els.forEach(countTo); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting && !en.target._done) { countTo(en.target); io.unobserve(en.target); } });
    }, { threshold: 0.5 });
    els.forEach(function (el) { io.observe(el); });
  };

  /* ---------- Scroll reveal ---------- */
  Q.reveal = function (scope) {
    var els = scope.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    scope.classList.add('js-reveal');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });
  };

  /* ---------- 3D tilt (fine pointers only, never with reduced motion) ---------- */
  Q.tilt = function (scope) {
    if (!fineMq.matches || Q.reduced()) return;
    scope.querySelectorAll('.q-tilt').forEach(function (el) {
      var max = parseFloat(el.getAttribute('data-tilt') || '4');
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--ry', ((x - 0.5) * max).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((0.5 - y) * max * 0.8).toFixed(2) + 'deg');
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        el.classList.add('is-tracking');
      });
      el.addEventListener('pointerleave', function () {
        el.classList.remove('is-tracking');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      });
    });
  };

  /* ---------- Waveform bars ---------- */
  Q.wave = function (el, n) {
    var html = '';
    for (var i = 0; i < n; i++) {
      var a = (Math.sin(i * 1.7) * 0.5 + 0.5) * 0.6 + (Math.sin(i * 0.37) * 0.5 + 0.5) * 0.4;
      html += '<i style="--i:' + i + ';--a:' + a.toFixed(2) + '"></i>';
    }
    el.innerHTML = html;
  };

  /* ---------- Live pipeline: tower -> RAM -> signal -> bank -> protected ---------- */
  Q.pipeline = function (el) {
    var stage = el.querySelector('.q-pipe-nodes');
    var nodes = el.querySelectorAll('.q-node');
    var dot = el.querySelector('.q-pipe-dot');
    var track = el.querySelector('.q-pipe-track');
    var lines = el.querySelectorAll('.q-log li');
    var wave = el.querySelector('.q-pipe-wave .q-wave');
    var status = el.querySelector('[data-pp-status]');
    var btn = el.querySelector('[data-pp-run]');
    var btnLabel = btn.querySelector('[data-i18n]');
    var run = 0, t0 = 0;
    if (wave) Q.wave(wave, 44);

    function sleep(ms) { return new Promise(function (r) { setTimeout(r, Q.reduced() ? Math.min(ms, 260) : ms); }); }
    function center(n) {
      var a = n.querySelector('.q-node-ic').getBoundingClientRect(), b = stage.getBoundingClientRect();
      return [a.left - b.left + a.width / 2, a.top - b.top + a.height / 2];
    }
    function fly(i, j, cls) {
      if (Q.reduced() || !dot.animate) return sleep(160);
      var p = center(nodes[i]), q = center(nodes[j]);
      dot.className = 'q-pipe-dot' + (cls ? ' ' + cls : '');
      var anim = dot.animate([
        { transform: 'translate(' + p[0] + 'px,' + p[1] + 'px)', opacity: 0 },
        { opacity: 1, offset: 0.15 },
        { opacity: 1, offset: 0.85 },
        { transform: 'translate(' + q[0] + 'px,' + q[1] + 'px)', opacity: 0 }
      ], { duration: 760, easing: 'cubic-bezier(.5,0,.3,1)' });
      return anim.finished.catch(function () {});
    }
    function node(i, cls) { nodes[i].className = 'q-node' + (cls ? ' ' + cls : ''); }
    function line(i) {
      var li = lines[i];
      li.querySelector('.t').textContent = '+' + ((performance.now() - t0) / 1000).toFixed(1) + 's';
      li.classList.add('in');
    }
    function progress(k) { track.style.setProperty('--p', String(k / 4)); }
    function setStatus(key, cls) {
      status.setAttribute('data-i18n', key);
      status.textContent = Q.t(key);
      status.className = 'q-chip ' + cls;
    }
    function reset() {
      nodes.forEach(function (n) { n.className = 'q-node'; });
      lines.forEach(function (li) { li.classList.remove('in'); });
      if (wave) wave.className = 'q-wave';
      progress(0);
      setStatus('pp.idle', '');
    }
    async function play() {
      var id = ++run;
      var live = function () { return id === run; };
      reset();
      t0 = performance.now();
      setStatus('pp.run', 'is-warn is-live');
      btnLabel.setAttribute('data-i18n', 'pp.again');
      btnLabel.textContent = Q.t('pp.again');
      node(0, 'is-on'); line(0); if (wave) wave.classList.add('is-on');
      await sleep(900); if (!live()) return;
      await fly(0, 1); if (!live()) return;
      progress(1); node(1, 'is-warn'); line(1);
      await sleep(1300); if (!live()) return;
      node(1, 'is-threat'); if (wave) wave.classList.add('is-threat'); line(2); Q.blip('press');
      await sleep(800); if (!live()) return;
      await fly(1, 2, 'is-threat'); if (!live()) return;
      progress(2); node(2, 'is-warn'); line(3);
      await sleep(700); if (!live()) return;
      await fly(2, 3, 'is-threat'); if (!live()) return;
      progress(3); node(3, 'is-info'); line(4); if (wave) wave.className = 'q-wave';
      await sleep(900); if (!live()) return;
      await fly(3, 4); if (!live()) return;
      progress(4); node(4, 'is-safe'); line(5);
      setStatus('pp.done', 'is-safe');
      Q.chime();
    }
    reset();
    btn.addEventListener('click', play);
    Q.onLang(function () { status.textContent = Q.t(status.getAttribute('data-i18n')); });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { io.disconnect(); play(); }
      }, { threshold: 0.45 });
      io.observe(el);
    }
    return { play: play, reset: reset };
  };

  /* ---------- Hero particle field: green dots flee the pointer, then spring home ---------- */
  Q.field = function (host, canvas) {
    if (!canvas || !canvas.getContext || Q.reduced()) return null;
    var ctx = canvas.getContext('2d');
    var dpr = 1, W = 0, H = 0, pts = [], mouse = { x: -1e4, y: -1e4, on: false }, raf = 0, color = '#3ddc97', active = 0;
    var PITCH = 24, RAD = 120, PUSH = 1.3, SPRING = 0.05, DAMP = 0.84;
    function build() {
      var r = host.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      pts = [];
      var pitch = W < 640 ? 20 : PITCH;
      for (var y = pitch / 2; y < H; y += pitch) for (var x = pitch / 2; x < W; x += pitch) {
        // whole hero, softly faded at the edges and a little stronger behind the globe
        var edge = Math.min(1, x / 30, (W - x) / 30, y / 24, (H - y) / 24);
        var gx = x / W - 0.72, gy = y / H - 0.45;
        var a = Math.max(0, edge) * (0.6 + 0.4 * Math.max(0, 1 - Math.sqrt(gx * gx * 3 + gy * gy * 3)));
        if (a > 0.02) pts.push({ hx: x, hy: y, x: x, y: y, vx: 0, vy: 0, a: a });
      }
      color = getComputedStyle(host).getPropertyValue('--green-ink').trim() || color;
      kick();
    }
    function step() {
      raf = 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = color;
      var moving = false;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        if (mouse.on) {
          var dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < RAD * RAD && d2 > 0.01) {
            var d = Math.sqrt(d2), f = Math.pow(1 - d / RAD, 2) * PUSH;
            p.vx += (dx / d) * f; p.vy += (dy / d) * f;
          }
        }
        p.vx += (p.hx - p.x) * SPRING; p.vy += (p.hy - p.y) * SPRING;
        p.vx *= DAMP; p.vy *= DAMP;
        p.x += p.vx; p.y += p.vy;
        var off = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
        if (off > 0.05 || Math.abs(p.vx) + Math.abs(p.vy) > 0.02) moving = true;
        var e = Math.min(1, off / 18);
        ctx.globalAlpha = p.a * (0.26 + 0.74 * e);
        var s = 2 + 1.6 * e;
        if (e < 0.12) ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s); // at rest a dot is two pixels wide
        else { ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, 6.2832); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      if (moving || mouse.on || active > performance.now()) raf = requestAnimationFrame(step);
    }
    function kick() { active = performance.now() + 400; if (!raf) raf = requestAnimationFrame(step); }
    host.addEventListener('pointermove', function (e) {
      var r = host.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; kick();
    }, { passive: true });
    host.addEventListener('pointerleave', function () { mouse.on = false; kick(); });
    window.addEventListener('resize', build);
    build();
    return { recolor: function () { color = getComputedStyle(host).getPropertyValue('--green-ink').trim() || color; kick(); } };
  };

  /* ---------- Copy to clipboard ---------- */
  Q.copy = function (scope) {
    scope.querySelectorAll('[data-copy]').forEach(function (b) {
      var label = b.querySelector('[data-i18n]');
      b.addEventListener('click', function () {
        var text = b.getAttribute('data-copy');
        var done = function () {
          label.setAttribute('data-i18n', 'ct.copied'); label.textContent = Q.t('ct.copied');
          b.classList.add('is-done');
          clearTimeout(b._t);
          b._t = setTimeout(function () { label.setAttribute('data-i18n', 'ct.copy'); label.textContent = Q.t('ct.copy'); b.classList.remove('is-done'); }, 1800);
        };
        var fallback = function () {
          var ta = document.createElement('textarea');
          ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch (e) {}
          document.body.removeChild(ta); done();
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
        else fallback();
      });
    });
  };
})();
