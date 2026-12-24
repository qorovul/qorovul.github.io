/* Live demo page (/demo/): microphone or file -> one phrase at a time -> POST /api/live -> text, risk and signs.
   The endpoint is demo/server.py on a local machine and lib/live.mjs on Netlify. */
(function () {
  var Q = window.QK, root = document.querySelector('.demo-page');
  if (!Q || !root) return;
  var skin = 'ice';
  try { skin = localStorage.getItem('qorovul.skin') || skin; } catch (e) {}
  root.dataset.skin = document.documentElement.dataset.skin = ['ice', 'iris', 'jade'].indexOf(skin) < 0 ? 'ice' : skin;
  var el = {}; root.querySelectorAll('[data-ld]').forEach(function (n) { el[n.dataset.ld] = n; });
  var signRows = {}; root.querySelectorAll('[data-sign]').forEach(function (n) { signRows[n.dataset.sign] = n; });
  var t = function (k) { return Q.t('ld.' + k); };
  var RATE = 16000, WARN = 0.35, health = null, poll = 0, call = null;
  var view = { status: 'load', extra: '', risk: 0, signs: {}, reason: '', state: 'idle' };

  /* ---------- page state ---------- */
  function mmss(s) { return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
  function paint() {
    el.status.textContent = t(view.status) + (view.extra ? ' ' + view.extra : '');
    el.status.dataset.live = String(!!call);
    el.out.dataset.state = view.state;
    el.verdict.textContent = t({ idle: 'wait', calm: 'safe', warn: 'warn', threat: 'threat' }[view.state]);
    el.reason.textContent = view.reason;
    el.mini.textContent = Math.round(view.risk * 100) + '% · ' + el.verdict.textContent; el.mini.dataset.state = view.state; // phones: the full result is below the fold
    el.score.textContent = Math.round(view.risk * 100);
    el.bar.style.transform = 'scaleX(' + view.risk + ')';
    Object.keys(signRows).forEach(function (k) {
      var row = signRows[k], q = row.querySelector('q'), hit = view.signs[k];
      row.classList.toggle('is-on', hit != null); q.hidden = !hit; q.textContent = hit || '';
    });
    if (health) el.note.textContent = t(health.engine === 'gemini' ? 'notegem' : 'noteloc');
  }
  function set(status, extra) { view.status = status; view.extra = extra || ''; paint(); }
  async function check() {
    clearTimeout(poll);
    try { var r = await fetch('/api/live', { cache: 'no-store' }); health = r.ok ? await r.json() : null; } catch (e) { health = null; }
    var ok = !!(health && health.ready);
    el.mic.disabled = el.pick.disabled = !ok; el.panel.hidden = !(health && health.panel);
    el.mark.style.left = (health && health.threshold || 0.6) * 100 + '%';
    if (call) return;
    if (ok) set('idle');
    else if (!health || !health.engine) set('off');
    else if (health.error) set('err', health.error);
    else { set('load'); poll = setTimeout(check, 1500); }
  }

  /* ---------- phrases: cut the stream at pauses, or at the quietest moment of a long sentence ---------- */
  function splitter(rate, emit) {
    var N = Math.round(rate * 0.02), frame = new Float32Array(N), fill = 0, levels = [], gate = 0.006, tick = 0;
    var pre = [], seg = [], loud = [], voiced = 0, spoken = 0, quiet = 0, on = false, pos = 0;
    function cut(k) {
      if (spoken >= 8) {
        var out = new Float32Array(k * N);
        for (var i = 0; i < k; i++) out.set(seg[i], i * N);
        emit(out, (pos - seg.length) * N / rate);
      }
      seg = seg.slice(k); loud = loud.slice(k); quiet = 0;
      spoken = loud.filter(function (e) { return e > gate; }).length;
    }
    function step(f) {
      var s = 0; for (var i = 0; i < N; i++) s += f[i] * f[i];
      var e = Math.sqrt(s / N); pos++;
      // the gate follows the background: three times the quiet tenth of the last three seconds
      levels.push(e); if (levels.length > 150) levels.shift();
      if (++tick % 10 === 0) { var a = levels.slice().sort(function (x, y) { return x - y; }); gate = Math.min(0.05, Math.max(0.006, a[Math.floor(a.length / 10)] * 3)); }
      var speech = e > gate;
      if (!on) {
        pre.push(f); if (pre.length > 15) pre.shift();
        voiced = speech ? voiced + 1 : Math.max(0, voiced - 1);
        if (voiced >= 4) { on = true; seg = pre; loud = seg.map(function () { return 0; }); pre = []; spoken = voiced; voiced = quiet = 0; }
        return;
      }
      seg.push(f); loud.push(e); if (speech) spoken++; quiet = speech ? 0 : quiet + 1;
      if (quiet >= 28) { cut(seg.length); on = false; }
      else if (seg.length >= 300) { var from = seg.length - 80, best = from; for (var j = from; j < seg.length; j++) if (loud[j] < loud[best]) best = j; cut(best + 1); }
    }
    return {
      push: function (d) { for (var i = 0; i < d.length; i++) { frame[fill++] = d[i]; if (fill === N) { step(frame); frame = new Float32Array(N); fill = 0; } } },
      flush: function () { if (on && seg.length) cut(seg.length); on = false; },
      speaking: function () { return on && quiet < 10; }
    };
  }
  async function wav(d, rate) {
    var o = new OfflineAudioContext(1, Math.max(1, Math.ceil(d.length / rate * RATE)), RATE), b = o.createBuffer(1, d.length, rate), n = o.createBufferSource();
    b.getChannelData(0).set(d); n.buffer = b; n.connect(o.destination); n.start();
    var s = (await o.startRendering()).getChannelData(0), u = new Uint8Array(44 + s.length * 2), v = new DataView(u.buffer);
    var w = function (p, x) { for (var i = 0; i < x.length; i++) u[p + i] = x.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + s.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, s.length * 2, true);
    for (var i = 0; i < s.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s[i])) * 32767, true);
    var bin = ''; for (var k = 0; k < u.length; k += 32768) bin += String.fromCharCode.apply(null, u.subarray(k, k + 32768));
    return btoa(bin);
  }

  /* ---------- waveform ---------- */
  var levels = [], raf = 0;
  function draw() {
    var c = el.wave, r = Math.min(devicePixelRatio || 1, 2), w = Math.round(c.clientWidth * r), h = Math.round(c.clientHeight * r);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    var g = c.getContext('2d'), s = getComputedStyle(el.out), step = 6 * r, n = Math.floor(w / step);
    g.clearRect(0, 0, w, h);
    g.fillStyle = s.getPropertyValue(view.state === 'threat' ? '--orange' : view.state === 'warn' ? '--amber' : '--green');
    for (var i = 0; i < n; i++) {
      var v = levels[levels.length - n + i] || 0, q = Math.max(3 * r, Math.min(1, Math.pow(v, 0.7) * 1.5) * h);
      g.globalAlpha = v ? 0.35 + 0.65 * i / n : 0.22; g.fillRect(i * step + r, (h - q) / 2, 4 * r, q);
    }
  }
  function loop() { raf = 0; draw(); if (call) raf = requestAnimationFrame(loop); }

  /* ---------- one call ---------- */
  function line(at, text, hot) {
    el.hint.hidden = true;
    var p = document.createElement('p'), tm = document.createElement('time');
    tm.textContent = mmss(at); p.append(tm, text); p.classList.toggle('is-hot', hot);
    var stick = el.text.scrollHeight - el.text.scrollTop - el.text.clientHeight < 60;
    el.text.append(p); if (stick) el.text.scrollTop = el.text.scrollHeight;
  }
  async function start(file) {
    if (call) return;
    var me = call = { stop: function () { me.over = true; }, over: false };
    var ac = new AudioContext(), stream = null, node;
    try {
      await ac.audioWorklet.addModule('/assets/demo-tap.js');
      if (file) { node = ac.createBufferSource(); node.buffer = await ac.decodeAudioData(await file.arrayBuffer()); node.connect(ac.destination); }
      else { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); node = ac.createMediaStreamSource(stream); }
      await ac.resume();
    } catch (e) { if (stream) stream.getTracks().forEach(function (x) { x.stop(); }); ac.close(); call = null; set(file ? 'bad' : 'micno'); return; }

    var tap = new AudioWorkletNode(ac, 'qorovul-tap'), rate = ac.sampleRate, heard = 0, silent = 0, queue = [], history = '', busy = false, wait = 0, fails = 0, limit = health.threshold || 0.6;
    var cut = splitter(rate, function (d, at) { queue.push({ d: d, at: at }); });
    view = { status: 'listen', extra: '', risk: 0, signs: {}, reason: '', state: 'calm' }; levels = [];
    Array.from(el.text.children).forEach(function (n) { if (n !== el.hint) n.remove(); }); el.hint.hidden = false;
    el.mic.hidden = el.pick.hidden = true; el.stop.hidden = false; el.lang.disabled = true; el.stop.focus({ preventScroll: true });
    tap.port.onmessage = function (e) {
      if (me.over) return;
      var d = e.data, m = 0; for (var i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
      heard += d.length; silent = m < 0.004 ? silent + d.length : 0;
      if (heard / 1024 % 2 === 0) { levels.push(m); if (levels.length > 400) levels.shift(); }
      cut.push(d);
    };
    node.connect(tap); tap.connect(ac.destination);
    if (file) { node.onended = me.stop; node.start(); }
    if (stream) stream.getAudioTracks()[0].onended = me.stop;
    paint(); loop();

    async function send() {
      // phrases that piled up while the last one was analysed go together, up to 15 seconds
      var part = queue.shift(), list = [part.d], len = part.d.length;
      while (queue.length && len + queue[0].d.length < rate * 15) { list.push(queue[0].d); len += queue.shift().d.length; }
      var all = new Float32Array(len), p = 0; list.forEach(function (d) { all.set(d, p); p += d.length; });
      var res = await fetch('/api/live', { method: 'POST', headers: { 'content-type': 'application/json', 'x-qorovul': '1' },
        body: JSON.stringify({ lang: el.lang.value, reply: Q.lang, history: history.slice(-4000), audio: await wav(all, rate) }) });
      var r = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        if (res.status === 429 && fails++ < 2) { queue.unshift({ d: all, at: part.at }); wait = Date.now() + 8000; }
        throw Error(res.status === 429 ? 'limit' : r.error || String(res.status));
      }
      fails = 0;
      var fresh = Object.keys(r.signs).some(function (k) { return !(k in view.signs); });
      if (r.text) { history += '\n' + r.text; line(part.at, r.text, fresh && r.risk >= WARN); }
      for (var k in r.signs) if (!view.signs[k]) view.signs[k] = r.signs[k];
      // once the threshold is crossed the alarm stays on until the call ends
      view.risk = view.state === 'threat' ? Math.max(view.risk, r.risk) : r.risk;
      view.reason = r.reason || view.reason;
      view.state = view.risk >= limit ? 'threat' : view.risk >= WARN ? 'warn' : 'calm';
    }
    while (true) {
      if (me.over && !me.cut) { me.cut = true; cut.flush(); if (stream) stream.getTracks().forEach(function (x) { x.stop(); }); }
      el.time.textContent = mmss(heard / rate);
      if (queue.length && !busy && Date.now() >= wait) {
        busy = true;
        send().then(function () { me.note = ''; }, function (e) { me.note = e.message || 'err'; }).then(function () { busy = false; paint(); });
      }
      var status = me.note === 'limit' ? 'limit' : me.note ? 'err' : busy ? 'think' : silent / rate > 4 && !file ? 'silent' : cut.speaking() ? 'speak' : 'listen';
      if (status !== view.status) set(status, me.note && me.note !== 'limit' ? me.note : '');
      if (me.over && !queue.length && !busy) break;
      await new Promise(function (r) { setTimeout(r, 80); });
    }
    ac.close(); call = null;
    el.mic.hidden = el.pick.hidden = false; el.stop.hidden = true; el.lang.disabled = false;
    if (!history) { view.state = 'idle'; }
    set(me.note === 'limit' ? 'limit' : me.note ? 'err' : 'ended', me.note && me.note !== 'limit' ? me.note : ''); draw(); el.mic.focus({ preventScroll: true });
  }

  /* ---------- wiring ---------- */
  Q.initTheme(root); Q.initLang(root);
  var menu = root.querySelector('details.settings');
  function relabel() {
    var b = root.querySelector('[data-q-lang][aria-pressed="true"]');
    if (b) root.querySelector('[data-active-lang]').textContent = b.dataset.short;
    document.title = t('title') + ' — Qorovul.AI'; paint();
  }
  Q.onLang(relabel); relabel();
  menu.addEventListener('click', function (e) { if (e.target.closest('button')) menu.open = false; });
  document.addEventListener('click', function (e) { if (!menu.contains(e.target)) menu.open = false; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu.open = false; });
  root.querySelector('[data-q-theme]').addEventListener('click', draw);
  window.addEventListener('resize', draw);
  window.addEventListener('pagehide', function () { if (call) call.stop(); });
  el.mic.onclick = function () { start(); };
  el.stop.onclick = function () { if (call) call.stop(); };
  el.pick.onclick = function () { el.file.click(); };
  el.file.onchange = function () { var f = el.file.files[0]; el.file.value = ''; if (f) start(f); };
  draw(); check();
})();
