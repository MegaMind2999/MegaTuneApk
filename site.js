/* MegaTune website. Everything here is drawn and played in the browser: no libraries, no requests.
   The page works without this file; it adds the live demo, the equalizer, the accent colours and the picture viewer. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  $$('.year').forEach(function (e) { e.textContent = new Date().getFullYear(); });

  /* ── The equalizer: the app's own bands and presets ── */
  var HZ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  var gains = [5, 4, 3, 1, -1, -1, 1, 3, 4, 5];
  var audio = null; // set once the demo is played with sound

  /* ── The demo song: 120 beats a minute, a line every two bars ── */
  var LINES = ['City lights are calling', 'Every window hums a song', 'Turn the evening up louder', 'We were quiet all along',
    'Harbour glowing in the water', 'Hold the melody a while', 'Neon drawing out the shoreline', 'Drifting slowly, mile by mile'];
  var BEAT = 0.5, LINE = 4;
  var CHORDS = [[220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [196, 246.94, 293.66, 440], [164.81, 246.94, 311.13, 392]];
  var NAMES = { glide: 'Glide', cascade: 'Cascade', wheel: 'Wheel', horizon: 'Horizon', wave: 'Wave', kinetic: 'Kinetic', neon: 'Neon',
    typewriter: 'Typewriter', stardust: 'Stardust', ink: 'Ink', flip: 'Flip', glitch: 'Glitch', orbit: 'Orbit', aurora: 'Aurora' };
  var MIX = ['kinetic', 'glide', 'neon', 'flip', 'wave', 'stardust', 'typewriter', 'wheel', 'orbit', 'ink', 'cascade', 'aurora', 'glitch', 'horizon'];
  var LISTS = { glide: 1, cascade: 1, wheel: 1, horizon: 1, wave: 1 };

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed & 0xffffff) / 0x1000000; }; }

  /* When each word of a line is sung, in seconds from the start of the line. */
  function timing(text) {
    var words = text.split(' '), total = 0, at = 0.45, out = [];
    words.forEach(function (w) { total += w.length + 1.5; });
    words.forEach(function (w) { var d = 2.6 * (w.length + 1.5) / total; out.push({ text: w, at: at, len: d * 0.92 }); at += d; });
    return out;
  }

  var stage = $('#stage');
  if (stage) demo(stage);
  function demo(stage) {
    var viz = $('.viz', stage), dust = $('.dust', stage), lyric = $('.lyric', stage), label = $('#style-now'), vizName = $('#viz-now');
    var g = viz.getContext('2d'), dg = dust.getContext('2d');
    var W = 1, H = 1, dpr = 1, t = 0, last = 0, raf = 0, visible = false, paused = calm.matches, playing = false;
    var picked = 'mix', shownLine = -1, shownStyle = '', flips = [], sparks = [], vizId = 0;
    var N = 64, raw = new Float32Array(N), bands = new Float32Array(N), caps = new Float32Array(N), fall = new Float32Array(N), bins = null;
    var VIZ = ['Pulse Columns', 'Retro LED', 'Mist Lines', 'Hyperdrive'];

    /* Words and letters as spans; every delay is counted from the start of the line. */
    function build(text, style, cls, sung) {
      var p = document.createElement('p'); p.className = 'line ' + cls;
      var r = rng(text.length * 7919 + style.length * 31 + 5), n = 0, letters = text.replace(/ /g, '').length;
      timing(text).forEach(function (w, wi) {
        var ws = document.createElement('span'); ws.className = 'w';
        ws.style.setProperty('--wt', w.at.toFixed(3) + 's'); ws.style.setProperty('--wi', wi);
        if (style === 'kinetic') {
          ws.style.setProperty('--r', (r() * 12 - 6).toFixed(1) + 'deg'); ws.style.setProperty('--s', (0.86 + r() * 0.5).toFixed(2));
          ws.style.setProperty('--y', (r() * 0.3 - 0.15).toFixed(2) + 'em'); if (wi % 3 === 1) ws.classList.add('alt');
        }
        w.text.split('').forEach(function (ch, ci) {
          var c = document.createElement('span'); c.className = 'c'; c.textContent = ch;
          c.style.setProperty('--i', n); c.style.setProperty('--f', (n / letters).toFixed(3)); c.style.setProperty('--q', r().toFixed(3));
          c.style.setProperty('--st', (sung ? w.at + w.len * ci / w.text.length : 0).toFixed(3) + 's');
          c.style.setProperty('--sl', (w.len / w.text.length).toFixed(3) + 's');
          if (style === 'flip' && cls === 'now') flips.push({ el: c, ch: ch.toUpperCase(), until: 0.12 + n * 0.022 + r() * 0.12, next: 0 });
          ws.appendChild(c); n++;
        });
        p.appendChild(ws); p.appendChild(document.createTextNode(' '));
      });
      return p;
    }

    function show(i, style) {
      var old = $('.group:not(.out)', lyric), text = LINES[i % LINES.length];
      flips = []; sparks = []; shownLine = i; shownStyle = style;
      if (old) { old.classList.add('out'); setTimeout(function () { old.remove(); }, 420); }
      var box = document.createElement('div'); box.className = 'group fx-' + style + (calm.matches ? ' calm' : '');
      if (LISTS[style]) box.appendChild(build(LINES[(i + LINES.length - 1) % LINES.length], style, 'before', false));
      box.appendChild(build(text, style, 'now', true));
      if (LISTS[style]) box.appendChild(build(LINES[(i + 1) % LINES.length], style, 'after', false));
      lyric.appendChild(box);
      if (label) label.textContent = NAMES[style];
      if (style === 'stardust' && !calm.matches) burst(box);
    }

    /* Stardust: every letter is built from sparks that fly in from where the last line was. */
    function burst(box) {
      var o = stage.getBoundingClientRect(), r = rng(shownLine * 97 + 11), cs = $$('.now .c', box), per = Math.min(16, Math.floor(420 / cs.length));
      sparks = [];
      cs.forEach(function (c) {
        var b = c.getBoundingClientRect(), x = b.left - o.left, y = b.top - o.top;
        for (var k = 0; k < per; k++) sparks.push({ x0: W * (0.15 + 0.7 * r()), y0: H * (0.1 + 0.6 * r()), x: x + b.width * r(), y: y + b.height * (0.25 + 0.55 * r()),
          a: r() * 0.25, l: 0.55 + r() * 0.3, s: 1 + r() * 1.8, h: r(), born: t });
      });
    }
    function drawSparks() {
      dg.clearRect(0, 0, dust.width, dust.height);
      if (!sparks.length) return;
      var alive = false;
      dg.save(); dg.scale(dpr, dpr); dg.globalCompositeOperation = 'lighter';
      sparks.forEach(function (p) {
        var u = (t - p.born - p.a) / p.l; if (u > 1.7) return; alive = true;
        var e = u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(1 - u, 3), sw = Math.sin(e * 3.1 + p.h * 9) * 26 * (1 - e);
        dg.globalAlpha = u < 0 ? 0.25 : u > 1 ? Math.max(0, 1 - (u - 1) / 0.7) : 0.35 + 0.65 * e;
        dg.fillStyle = p.h < 0.4 ? '#c4b5fd' : p.h < 0.75 ? '#67e8f9' : '#f9a8d4';
        dg.fillRect(p.x0 + (p.x - p.x0) * e + sw, p.y0 + (p.y - p.y0) * e + sw * 0.6, p.s, p.s);
      });
      dg.restore(); if (!alive) sparks = [];
    }

    /* The spectrum: of the real sound when it plays, else worked out from the same song. */
    function spectrum() {
      var i;
      if (playing && audio) {
        if (!bins) bins = new Uint8Array(audio.analyser.frequencyBinCount);
        audio.analyser.getByteFrequencyData(bins);
        var hz = audio.ctx.sampleRate / 2 / bins.length;
        for (i = 0; i < N; i++) {
          var a = 36 * Math.pow(420, i / N) / hz, b = 36 * Math.pow(420, (i + 1) / N) / hz, m = 0;
          for (var k = Math.floor(a); k <= Math.max(Math.floor(a), Math.floor(b)); k++) m = Math.max(m, bins[k] || 0);
          raw[i] = m ? Math.pow(clamp((m - 60 + 70 * i / N) / 190, 0, 1), 1.15) : 0;
        }
        return;
      }
      var beat = t / BEAT, kick = Math.exp(-(beat % 1) * 5), six = (beat * 4) % 1, step = Math.floor(beat * 4) % 16;
      var hat = Math.exp(-six * 4) * (step % 2 ? 0.9 : 0.45), snare = Math.exp(-((beat + 1) % 2) * 5);
      var ch = CHORDS[Math.floor(t / 2) % 4], arp = ch[(step * 3) % 4] * 2, arpE = Math.exp(-six * 2.2);
      for (i = 0; i < N; i++) {
        var f = 36 * Math.pow(420, i / N), v = 0.95 * kick * Math.exp(-Math.pow(Math.log2(f / 55) / 0.8, 2));
        for (var c = 0; c < 4; c++) for (var o = 1; o < 5; o++) v += 0.36 / Math.sqrt(o) * Math.exp(-Math.pow(Math.log2(f / (ch[c] * o)) / 0.14, 2));
        for (o = 1; o < 6; o++) v += 0.5 * arpE / Math.sqrt(o) * Math.exp(-Math.pow(Math.log2(f / (arp * o)) / 0.17, 2));
        v += snare * 0.4 * Math.exp(-Math.pow(Math.log2(f / 1800) / 1.5, 2)) + hat * 0.5 * Math.exp(-Math.pow(Math.log2(f / 9500) / 0.8, 2));
        v *= Math.pow(10, gainAt(f) / 60) * (0.9 + 0.1 * Math.sin(i * 1.7 + t * 5));
        raw[i] = clamp(v * 0.86 + 0.06, 0, 1);
      }
    }
    function settle(dt) {
      for (var i = 0; i < N; i++) {
        bands[i] += (raw[i] - bands[i]) * (raw[i] > bands[i] ? 1 - Math.exp(-dt * 34) : 1 - Math.exp(-dt * 8));
        if (bands[i] >= caps[i]) { caps[i] = bands[i]; fall[i] = -0.35; } else { fall[i] += dt * 1.5; caps[i] = Math.max(bands[i], caps[i] - Math.max(0, fall[i]) * dt); }
      }
    }
    function bar(i, n, a) { var f = i * (N - 1) / (n - 1), k = Math.floor(f); return a[k] + (a[Math.min(N - 1, k + 1)] - a[k]) * (f - k); }

    var stars = null, grad = null, gradFor = '';
    function paint(dt) {
      var bass = (bands[2] + bands[4] + bands[6]) / 3, base = H * (W < 700 ? 0.7 : 0.86), span = H * (W < 700 ? 0.4 : 0.5), i, n, v;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      if (gradFor !== vizId + ':' + H) {
        gradFor = vizId + ':' + H; grad = g.createLinearGradient(0, base, 0, base - span);
        (vizId === 1 ? ['#19e35b', '#6beb3a', '#f4e13a', '#ff9a26', '#ff2b2b'] : ['#5b5bff', '#b14dff', '#ff4d9d', '#ffa25c']).forEach(function (c, k, a) { grad.addColorStop(k / (a.length - 1), c); });
      }
      if (vizId === 0) {
        n = W < 560 ? 28 : W < 900 ? 44 : 64;
        var pad = W * 0.03, st = (W - pad * 2) / n, bw = st * 0.66;
        g.fillStyle = grad; g.beginPath();
        for (i = 0; i < n; i++) { v = Math.max(3, bar(i, n, bands) * span); rr(pad + i * st + (st - bw) / 2, base - v, bw, v, Math.min(5, bw / 2)); }
        g.fill();
        g.globalAlpha = 0.2; g.beginPath();
        for (i = 0; i < n; i++) { v = Math.max(2, bar(i, n, bands) * span * 0.22); g.rect(pad + i * st + (st - bw) / 2, base + 4, bw, v); }
        g.fillStyle = '#7a5bff'; g.fill(); g.globalAlpha = 1;
        g.fillStyle = '#ffe4c4'; g.beginPath();
        for (i = 0; i < n; i++) g.rect(pad + i * st + (st - bw) / 2, base - bar(i, n, caps) * span - 7, bw, 2.5);
        g.fill();
      } else if (vizId === 1) {
        n = W < 560 ? 18 : W < 900 ? 30 : 44;
        var p1 = W * 0.03, s1 = (W - p1 * 2) / n, rows = 22, rh = span / rows, lit = new Path2D(), off = new Path2D();
        for (i = 0; i < n; i++) {
          var on = Math.round(bar(i, n, bands) * rows), cap = Math.round(bar(i, n, caps) * rows);
          for (var k = 0; k < rows; k++) (k < Math.max(1, on) || k === cap ? lit : off).rect(p1 + i * s1 + 1.5, base - (k + 1) * rh + 1.5, s1 - 3, rh - 3);
        }
        g.fillStyle = grad; g.globalAlpha = 0.1; g.fill(off); g.globalAlpha = 1; g.fill(lit);
      } else if (vizId === 2) {
        g.globalCompositeOperation = 'lighter'; g.lineWidth = 1.2;
        var mid = H * 0.66, L = W < 560 ? 16 : 26;
        for (var l = 0; l < L; l++) {
          var u = l / (L - 1), amp = (u * 2 - 1);
          g.strokeStyle = 'hsla(' + (180 + 80 * u) + ',90%,64%,' + (0.2 + 0.3 * (1 - Math.abs(amp))) + ')'; g.beginPath();
          for (var x = 0; x <= W; x += 7) {
            var q = x / W, env = Math.pow(Math.sin(Math.PI * q), 2), b = bar(Math.abs(q * 2 - 1) * 40, 64, bands);
            var y = mid + amp * env * span * (0.12 + 0.75 * b) + Math.sin(q * 9 + t * 1.3 + l * 0.22) * 7 * env;
            if (x) g.lineTo(x, y); else g.moveTo(x, y);
          }
          g.stroke();
        }
        g.globalCompositeOperation = 'source-over';
      } else {
        if (!stars) { var r = rng(77); stars = []; for (i = 0; i < 260; i++) stars.push({ a: r() * 6.283, z: r(), s: 0.6 + r(), h: r() }); }
        var cx = W / 2, cy = H * 0.44, R = Math.hypot(W, H) * 0.6, sp = (0.1 + 0.75 * bass * bass) * dt; g.lineCap = 'round';
        stars.forEach(function (s) {
          s.z += sp * (0.4 + s.z); if (s.z > 1) s.z = 0.02 + (s.z % 1) * 0.1;
          var d = s.z * s.z * R, e = Math.min(R, d + 3 + s.z * 90 * (0.15 + bass)), co = Math.cos(s.a), si = Math.sin(s.a);
          g.strokeStyle = s.h < 0.5 ? '#9cc3ff' : s.h < 0.8 ? '#c4a8ff' : '#e9fbff'; g.globalAlpha = Math.min(0.95, s.z * 1.5); g.lineWidth = 0.6 + s.z * 1.7 * s.s;
          g.beginPath(); g.moveTo(cx + co * d, cy + si * d); g.lineTo(cx + co * e, cy + si * e); g.stroke();
        });
        g.globalAlpha = 1;
      }
    }
    function rr(x, y, w, h, r) { if (g.roundRect) g.roundRect(x, y, w, h, [r, r, 1, 1]); else g.rect(x, y, w, h); }

    function flip() {
      var lt = t % LINE;
      flips.forEach(function (f) {
        if (f.done || lt < f.next) return;
        if (lt >= f.until || calm.matches) { f.el.textContent = f.ch; f.done = true; return; }
        f.el.textContent = String.fromCharCode(65 + Math.floor(Math.random() * 26)); f.next = lt + 0.055;
      });
    }
    function lineNow() {
      var i = Math.floor(t / LINE), style = picked === 'mix' ? MIX[i % MIX.length] : picked;
      if (i !== shownLine || style !== shownStyle) show(i, style);
    }
    function frame(ms) {
      raf = 0; if (!visible || paused || document.hidden) return;
      var dt = clamp((ms - last) / 1000, 0, 0.05); last = ms; // a first frame can be stamped before "last"
      if (playing && audio) t = audio.now(); else t += dt;
      lineNow(); flip();
      if (!calm.matches) { spectrum(); settle(dt); paint(dt); drawSparks(); }
      raf = requestAnimationFrame(frame);
    }
    function run() { if (!raf && visible && !paused && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    function still() { // one frame, for "reduce motion" and for a paused start
      var keep = t; t = 1.62; spectrum(); for (var i = 0; i < 40; i++) settle(0.05); paint(0); t = keep; if (shownLine < 0) lineNow();
    }
    function size() {
      var b = stage.getBoundingClientRect(); W = b.width; H = b.height; dpr = Math.min(2, window.devicePixelRatio || 1); gradFor = '';
      [viz, dust].forEach(function (c) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); });
      if (paused || calm.matches) still();
    }

    /* Buttons */
    var playBtn = $('#play'), holdBtn = $('#hold');
    function marks() {
      stage.classList.toggle('held', paused); stage.classList.toggle('sounding', playing);
      playBtn.setAttribute('aria-pressed', playing); $('span', playBtn).textContent = playing ? 'Stop the sound' : 'Play with sound';
      holdBtn.setAttribute('aria-pressed', paused); holdBtn.setAttribute('aria-label', paused ? 'Start the animation' : 'Pause the animation'); holdBtn.title = holdBtn.getAttribute('aria-label');
    }
    playBtn.addEventListener('click', function () {
      if (playing) { playing = false; audio.stop(); if (calm.matches) paused = true; }
      else {
        if (!audio) audio = synth();
        if (!audio) { playBtn.disabled = true; return; }
        audio.start(); playing = true; paused = false; shownLine = -1; t = 0;
      }
      marks(); run();
    });
    holdBtn.addEventListener('click', function () { paused = !paused; if (paused && playing) { playing = false; audio.stop(); } marks(); run(); });
    $('#viz-next').addEventListener('click', function () { vizId = (vizId + 1) % VIZ.length; gradFor = ''; vizName.textContent = VIZ[vizId]; if (paused || calm.matches) still(); });
    $$('#styles button').forEach(function (b) {
      b.addEventListener('click', function () {
        picked = b.dataset.fx; $$('#styles button').forEach(function (o) { o.setAttribute('aria-pressed', o === b); });
        var i = Math.max(0, Math.floor(t / LINE));
        if (!playing) t = i * LINE; // start the line again so the arrival can be seen
        show(i, picked === 'mix' ? MIX[i % MIX.length] : picked);
      });
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden && playing) { playing = false; audio.stop(); marks(); } run(); });
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting; stage.classList.toggle('away', !visible); run();
    }, { threshold: 0.05 }).observe(stage);
    if (window.ResizeObserver) new ResizeObserver(size).observe(stage); else window.addEventListener('resize', size);
    size(); marks(); lineNow();
  }

  /* A small synthesizer: pad, bass, arpeggio and drums, through the equalizer below. */
  function synth() {
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    var ctx = new AC(), out = ctx.createGain(), an = ctx.createAnalyser(), comp = ctx.createDynamicsCompressor(), pre = ctx.createGain(), timer = 0, t0 = 0, step = 0, on = false;
    var eq = HZ.map(function (f, i) { var b = ctx.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = f; b.Q.value = 1.41; b.gain.value = gains[i]; return b; });
    var node = pre; pre.gain.value = 0.5; eq.forEach(function (b) { node.connect(b); node = b; });
    node.connect(comp); comp.connect(out); out.connect(an); an.connect(ctx.destination); an.fftSize = 4096; an.smoothingTimeConstant = 0.55; an.minDecibels = -90; an.maxDecibels = -14; out.gain.value = 0;
    var noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    function voice(type, f, at, len, vol, cut, pan) {
      var o = ctx.createOscillator(), a = ctx.createGain(), lp = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = cut;
      a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(vol, at + Math.min(0.3, len * 0.1) * (len > 1 ? 1 : 0.1)); a.gain.setTargetAtTime(0, at + len * (len > 1 ? 0.8 : 0.12), len > 1 ? 0.12 : len * 0.4);
      o.connect(lp); lp.connect(a); if (ctx.createStereoPanner && pan) { var p = ctx.createStereoPanner(); p.pan.value = pan; a.connect(p); p.connect(pre); } else a.connect(pre);
      o.start(at); o.stop(at + len + 0.6);
    }
    function hit(at, len, vol, type, f) {
      var s = ctx.createBufferSource(), a = ctx.createGain(), b = ctx.createBiquadFilter(); s.buffer = noise; b.type = type; b.frequency.value = f;
      a.gain.setValueAtTime(vol, at); a.gain.exponentialRampToValueAtTime(0.001, at + len); s.connect(b); b.connect(a); a.connect(pre); s.start(at, Math.random() * 0.5); s.stop(at + len + 0.05);
    }
    function kick(at) {
      var o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(46, at + 0.11);
      a.gain.setValueAtTime(0.85, at); a.gain.exponentialRampToValueAtTime(0.001, at + 0.32); o.connect(a); a.connect(pre); o.start(at); o.stop(at + 0.35);
    }
    function play16(n, at) {
      var bar = Math.floor(n / 16), s = n % 16, c = CHORDS[bar % 4], full = bar % 16 > 1;
      if (s === 0) c.forEach(function (f, k) { voice('sawtooth', f * 0.998, at, 2, 0.045, 1500, k % 2 ? 0.5 : -0.5); voice('sawtooth', f * 1.003, at, 2, 0.045, 1900, k % 2 ? -0.4 : 0.4); });
      if (full && (s % 8 === 0 || s % 8 === 3 || s % 8 === 6)) voice('triangle', c[0] / (c[0] > 190 ? 4 : 2), at, 0.4, 0.42, 700, 0);
      voice('square', c[(s * 3) % 4] * (s % 5 === 0 ? 4 : 2), at, 0.24, 0.05, 3800, s % 2 ? 0.6 : -0.6);
      if (full && s % 4 === 0) kick(at);
      if (full && s % 8 === 4) hit(at, 0.17, 0.3, 'bandpass', 1900);
      hit(at, 0.045, s % 4 === 2 ? 0.16 : 0.07, 'highpass', 8000);
    }
    function pump() { while (t0 + step * BEAT / 4 < ctx.currentTime + 0.35) { play16(step, t0 + step * BEAT / 4); step++; } }
    return {
      ctx: ctx, analyser: an,
      now: function () { return Math.max(0, ctx.currentTime - t0 - (ctx.outputLatency || 0)); },
      start: function () {
        ctx.resume(); on = true; step = 0; t0 = ctx.currentTime + 0.12; out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0.7, ctx.currentTime, 0.03);
        pump(); clearInterval(timer); timer = setInterval(pump, 90);
      },
      stop: function () { on = false; clearInterval(timer); out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(function () { if (!on) ctx.suspend(); }, 450); },
      tune: function () { eq.forEach(function (b, i) { b.gain.setTargetAtTime(gains[i], ctx.currentTime, 0.03); }); }
    };
  }

  /* Response of the ten peaking filters at f (RBJ cookbook, Q 1.41), in dB: the curve the app draws. */
  function gainAt(f) {
    var sum = 0, sr = 48000, cw = Math.cos(2 * Math.PI * f / sr), c2 = 2 * cw * cw - 1;
    for (var i = 0; i < 10; i++) {
      if (!gains[i]) continue;
      var A = Math.pow(10, gains[i] / 40), w = 2 * Math.PI * HZ[i] / sr, al = Math.sin(w) / 2.82, k = -2 * Math.cos(w);
      sum += 10 * Math.log10(mag(1 + al * A, k, 1 - al * A, cw, c2) / mag(1 + al / A, k, 1 - al / A, cw, c2));
    }
    return sum;
  }
  function mag(a, b, c, cw, c2) { return a * a + b * b + c * c + 2 * (a * b + b * c) * cw + 2 * a * c * c2; }

  var eqSvg = $('#eq');
  if (eqSvg) (function () {
    var curve = $('.eq-curve', eqSvg), fill = $('.eq-fill', eqSvg), knobs = $$('.eq-knob', eqSvg), chips = $$('#presets button');
    var X = function (i) { return 40 + i * 80; }, K = 10, Y = function (db) { return K * (15 - db); }; // K: units per dB, more on a phone
    var xs = []; for (var x = 0; x <= 800; x += 8) xs.push(x);
    function draw() {
      var d = xs.map(function (x) { return x + ' ' + Y(clamp(gainAt(31.25 * Math.pow(2, (x - 40) / 80)), -14, 14)).toFixed(1); }).join('L');
      curve.setAttribute('d', 'M' + d); fill.setAttribute('d', 'M0 ' + Y(0) + 'L' + d + 'L800 ' + Y(0) + 'Z');
      knobs.forEach(function (k, i) {
        k.setAttribute('transform', 'translate(' + X(i) + ' ' + Y(gains[i]) + ')'); k.setAttribute('aria-valuenow', gains[i]);
        k.setAttribute('aria-valuetext', (gains[i] > 0 ? '+' : '') + gains[i] + ' dB');
      });
      if (audio) audio.tune();
    }
    function set(i, db) { gains[i] = Math.round(clamp(db, -12, 12) * 2) / 2; chips.forEach(function (c) { c.setAttribute('aria-pressed', false); }); draw(); }
    knobs.forEach(function (k, i) {
      k.addEventListener('pointerdown', function (e) { k.setPointerCapture(e.pointerId); k.classList.add('on'); e.preventDefault(); k.focus({ preventScroll: true }); });
      k.addEventListener('pointermove', function (e) {
        if (!k.hasPointerCapture(e.pointerId)) return;
        var b = eqSvg.getBoundingClientRect(); set(i, 15 - (e.clientY - b.top) / b.height * eqSvg.viewBox.baseVal.height / K);
      });
      ['pointerup', 'pointercancel'].forEach(function (n) { k.addEventListener(n, function () { k.classList.remove('on'); }); });
      k.addEventListener('keydown', function (e) {
        var s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 3, PageDown: -3 }[e.key];
        if (s) { e.preventDefault(); set(i, gains[i] + s); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); set(i, e.key === 'Home' ? -12 : 12); }
      });
    });
    chips.forEach(function (c) {
      c.addEventListener('click', function () {
        var to = c.dataset.b.split(',').map(Number), from = gains.slice(), s = performance.now();
        chips.forEach(function (o) { o.setAttribute('aria-pressed', o === c); });
        (function step(now) {
          var u = calm.matches ? 1 : clamp((now - s) / 260, 0, 1), e = 1 - Math.pow(1 - u, 3);
          for (var i = 0; i < 10; i++) gains[i] = u === 1 ? to[i] : from[i] + (to[i] - from[i]) * e;
          draw(); if (u < 1) requestAnimationFrame(step);
        })(s);
      });
    });
    var narrow = window.matchMedia('(max-width: 700px)');
    function fit() {
      K = narrow.matches ? 19 : 10; var h = narrow.matches ? 640 : 330; eqSvg.setAttribute('viewBox', '0 0 800 ' + h);
      $('.eq-grid', eqSvg).setAttribute('d', [12, 6, 0, -6, -12].map(function (d) { return 'M0 ' + Y(d) + 'H800'; }).join(''));
      $$('text', eqSvg).forEach(function (t) { t.setAttribute('y', h - 8); }); draw();
    }
    if (narrow.addEventListener) narrow.addEventListener('change', fit); fit();
  })();

  /* ── Accent colours: the 16 of the app, on this page ── */
  $$('#accents button').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = b.dataset.c.split(','), s = document.documentElement.style;
      s.setProperty('--ink-l', '#' + c[0]); s.setProperty('--ink-d', '#' + c[1]); s.setProperty('--a1', '#' + c[2]); s.setProperty('--a2', '#' + c[3]); s.setProperty('--on', c[4] || '#fff');
      $$('#accents button').forEach(function (o) { o.setAttribute('aria-pressed', o === b); });
      $('#accent-now').textContent = b.getAttribute('aria-label');
    });
  });

  /* ── Pictures open big ── */
  var pics = $$('a.zoom'), box = $('#viewer');
  if (box && box.showModal) {
    var im = $('img', box), cap = $('figcaption', box), cur = 0;
    var open = function (i) {
      cur = (i + pics.length) % pics.length; var a = pics[cur], s = $('img', a);
      im.src = a.getAttribute('href'); im.alt = s.alt; im.width = s.getAttribute('width'); im.height = s.getAttribute('height'); cap.textContent = a.dataset.cap || s.alt;
      if (!box.open) box.showModal();
    };
    pics.forEach(function (a, i) { a.addEventListener('click', function (e) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); open(i); }); });
    $('.prev', box).addEventListener('click', function () { open(cur - 1); }); $('.next', box).addEventListener('click', function () { open(cur + 1); });
    box.addEventListener('click', function (e) { if (e.target === box || e.target.tagName === 'FIGURE') box.close(); });
    box.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') open(cur - 1); else if (e.key === 'ArrowRight') open(cur + 1); });
    var x0 = null;
    box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', function (e) { if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) open(cur + (dx < 0 ? 1 : -1)); });
  }
})();
