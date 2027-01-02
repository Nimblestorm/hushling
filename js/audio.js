/* All sound is synthesised here with WebAudio. No samples. */
(function (root) {
  'use strict';
  var ctx = null, master, dry, wet, noiseBuf, drone, volume = 0.7, muted = false, dripTimer = 0;
  // each kind of sound has its own slider, on top of the main volume
  var levels = { hum: 1, voice: 1, world: 1, music: 1 }, buses = {}, channel = 'world';
  var VOICE = ['call', 'step', 'hum', 'throw', 'echoes'];
  var MUSIC = ['chime', 'twinkle', 'pickup', 'found', 'won', 'swell', 'boom', 'ui'];
  function channelOf(name) { return VOICE.indexOf(name) >= 0 ? 'voice' : MUSIC.indexOf(name) >= 0 ? 'music' : 'world'; }
  function bus(into) { var g = ctx.createGain(); g.connect(into); return g; }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
    var comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    dry = ctx.createGain(); dry.connect(master);
    // cave reverb: an impulse of decaying noise
    var len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = ir.getChannelData(c), lp = 0;
      for (var i = 0; i < len; i++) {
        var k = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.45 * k);
        d[i] = lp * Math.pow(1 - k, 2.6) * (i < 400 ? i / 400 : 1);
      }
    }
    var conv = ctx.createConvolver(); conv.buffer = ir;
    wet = ctx.createGain(); wet.gain.value = 0.85; wet.connect(conv); conv.connect(master);
    // one way in to the dry sound and one to the echo for every slider
    Object.keys(levels).forEach(function (k) {
      buses[k] = { dry: bus(dry), wet: bus(wet) };
      buses[k].dry.gain.value = buses[k].wet.gain.value = levels[k];
    });
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var n = noiseBuf.getChannelData(0);
    for (i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // the breathing of the mountain
    drone = ctx.createGain(); drone.gain.value = 0.05; drone.connect(buses.hum.dry);
    var filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 220; filt.connect(drone);
    [55, 55.4, 82.6].forEach(function (f, j) {
      var o = ctx.createOscillator(); o.type = j === 2 ? 'sine' : 'triangle'; o.frequency.value = f;
      var g = ctx.createGain(); g.gain.value = j === 2 ? 0.35 : 0.6; o.connect(g); g.connect(filt); o.start();
    });
    var lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 0.02; lfo.connect(lg); lg.connect(drone.gain); lfo.start();
  }

  // false until the browser lets the context play; sounds made before then would all pile up
  function running() { return !!ctx && ctx.state === 'running'; }

  function out(pan, send) {
    var g = ctx.createGain();
    var node = g;
    if (ctx.createStereoPanner) {
      var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); node = p;
    }
    node.connect(buses[channel].dry);
    var s = ctx.createGain(); s.gain.value = send === undefined ? 0.5 : send; node.connect(s); s.connect(buses[channel].wet);
    return g;
  }

  function tone(o) {
    if (!ctx) return;
    var t = ctx.currentTime + (o.delay || 0);
    var osc = ctx.createOscillator(), g = out(o.pan, o.send);
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); osc.start(t); osc.stop(t + o.dur + 0.05);
  }

  function hiss(o) {
    if (!ctx) return;
    var t = ctx.currentTime + (o.delay || 0);
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.value = o.f; f.Q.value = o.q || 1;
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
    var g = out(o.pan, o.send);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.05);
  }

  var pan = function (x) { return x === undefined ? 0 : (x / 160 - 1) * 0.7; };
  var SCALE = [523.25, 587.33, 698.46, 783.99, 880, 1046.5];

  var sfx = {
    call: function (p, x) {
      var v = 0.10 + p * 0.28, d = 0.11 + p * 0.22, f = 1500 - p * 650;
      tone({ f: f, to: f * 1.9, dur: d, vol: v, pan: pan(x), send: 0.6 + p * 0.6 });
      tone({ f: f * 0.5, to: f * 0.92, dur: d * 1.2, vol: v * 0.45, type: 'triangle', pan: pan(x), send: 0.8 });
    },
    step: function (ground, x) {
      if (ground === '~') { hiss({ f: 1400, to: 500, q: 0.8, dur: 0.22, vol: 0.12, pan: pan(x) }); tone({ f: 500, to: 900, dur: 0.07, vol: 0.03, delay: 0.05, pan: pan(x) }); }
      else if (ground === ',') hiss({ f: 350, q: 0.5, type: 'lowpass', dur: 0.12, vol: 0.05, pan: pan(x), send: 0.05 });
      else hiss({ f: 2100 + Math.random() * 900, q: 3, dur: 0.055, vol: 0.055, pan: pan(x), send: 0.5 });
    },
    thud: function (x, kind, dist) {
      var v = Math.max(0, 1 - dist / 220);
      if (v <= 0) return;
      tone({ f: kind === 'L' ? 62 : 95, to: 40, dur: 0.18, vol: 0.28 * v, pan: pan(x), send: 0.5 });
      hiss({ f: 300, type: 'lowpass', dur: 0.09, vol: 0.07 * v, pan: pan(x) });
    },
    wake: function (x, kind) {
      var f = kind === 'L' ? 70 : kind === 'p' ? 130 : 105;
      tone({ f: f, to: f * 1.8, dur: 0.55, vol: 0.20, type: 'sawtooth', attack: 0.12, pan: pan(x) });
      tone({ f: f * 1.51, to: f * 2.2, dur: 0.5, vol: 0.08, type: 'square', attack: 0.1, pan: pan(x) });
    },
    // taps: [{delay, pan, dist}] — the cave answering, later the farther it is
    echoes: function (taps, power) {
      taps.forEach(function (t) {
        var fade = Math.max(0, 1 - t.dist / 260);
        hiss({ f: 1900 - t.dist * 4, q: 9, dur: 0.09, vol: (0.03 + power * 0.09) * fade * fade, delay: t.delay, pan: t.pan, send: 1.1 });
      });
    },
    heart: function (v) { tone({ f: 58, to: 38, dur: 0.13, vol: 0.30 * v, send: 0.1 }); tone({ f: 52, to: 34, dur: 0.12, vol: 0.20 * v, delay: 0.17, send: 0.1 }); },
    stir: function (x) { tone({ f: 150, to: 95, dur: 0.4, vol: 0.09, type: 'triangle', attack: 0.1, pan: pan(x) }); hiss({ f: 420, q: 2, dur: 0.35, vol: 0.05, attack: 0.15, pan: pan(x) }); },
    chime: function (i, x) { var f = SCALE[[0, 3, 1, 4, 2, 5, 3][i % 7]]; tone({ f: f, dur: 2.2, vol: 0.04, pan: pan(x), send: 1.4, attack: 0.03 }); tone({ f: f * 2.76, dur: 0.8, vol: 0.008, pan: pan(x), send: 1 }); },
    sleep: function () { hiss({ f: 500, to: 200, type: 'lowpass', dur: 0.9, vol: 0.06, attack: 0.3 }); },
    crystal: function (i, x) {
      var f = SCALE[[0, 2, 3, 4, 5][i % 5]];
      [1, 2.76, 5.4].forEach(function (m, k) { tone({ f: f * m, dur: 2.4 - k * 0.7, vol: 0.16 / (k + 1), pan: pan(x), send: 0.9 }); });
    },
    twinkle: function (x) { [0, 2, 4].forEach(function (n, k) { tone({ f: SCALE[n] * 2, dur: 0.5, vol: 0.045, delay: k * 0.09, pan: pan(x), send: 1 }); }); },
    pickup: function () { [0, 2, 3, 5].forEach(function (n, k) { tone({ f: SCALE[n], dur: 1.1, vol: 0.16, delay: k * 0.11, type: 'triangle', send: 0.9 }); }); },
    found: function () { [3, 5, 3, 4, 5].forEach(function (n, k) { tone({ f: SCALE[n] * 1.5, to: SCALE[n] * 1.62, dur: 0.35, vol: 0.12, delay: k * 0.16, send: 0.8 }); }); },
    reply: function (x, following) { var v = following ? 0.05 : 0.17; tone({ f: 1750, to: 2500, dur: 0.12, vol: v, pan: pan(x), send: 1 }); tone({ f: 2100, to: 2900, dur: 0.14, vol: v * 0.8, delay: 0.17, pan: pan(x), send: 1 }); },
    throw: function () { hiss({ f: 800, to: 2600, q: 2, dur: 0.25, vol: 0.09 }); },
    pebble: function (n, x) { var f = [880, 784, 698][n % 3]; tone({ f: f, dur: 0.7, vol: 0.2 - n * 0.03, pan: pan(x), send: 0.8 }); tone({ f: f * 2.01, dur: 0.3, vol: 0.07, pan: pan(x) }); hiss({ f: 3000, q: 5, dur: 0.04, vol: 0.1, pan: pan(x) }); },
    door: function () { tone({ f: 80, to: 45, dur: 1.6, vol: 0.3, type: 'sawtooth', attack: 0.2, send: 0.8 }); hiss({ f: 240, type: 'lowpass', dur: 1.6, vol: 0.14, attack: 0.3 }); [0, 3, 5].forEach(function (n, k) { tone({ f: SCALE[n], dur: 2, vol: 0.1, delay: 0.5 + k * 0.18, send: 1 }); }); },
    caught: function () { tone({ f: 220, to: 35, dur: 1.1, vol: 0.4, type: 'sawtooth', send: 0.6 }); hiss({ f: 1200, to: 100, type: 'lowpass', dur: 0.8, vol: 0.3 }); },
    won: function () { [0, 1, 3, 2, 3, 5].forEach(function (n, k) { tone({ f: SCALE[n], dur: 1.6, vol: 0.13, delay: k * 0.2, type: 'triangle', send: 1 }); tone({ f: SCALE[n] / 2, dur: 1.6, vol: 0.06, delay: k * 0.2, send: 0.7 }); }); },
    roar: function (x, dist) {
      var v = Math.max(0, 1 - dist / 220);
      if (v > 0) hiss({ f: 700, q: 0.4, type: 'lowpass', dur: 0.9, vol: 0.11 * v, attack: 0.3, pan: pan(x) });
    },
    hum: function (x) {
      tone({ f: 98, to: 92, dur: 1.8, vol: 0.22, type: 'triangle', attack: 0.25, pan: pan(x), send: 1 });
      tone({ f: 147, to: 140, dur: 1.6, vol: 0.09, attack: 0.3, pan: pan(x), send: 1 });
    },
    // a slow chord under the intro movie
    swell: function (f, dur) {
      [1, 1.5, 2, 2.52].forEach(function (m, k) {
        tone({ f: f * m, dur: dur, vol: 0.05 - k * 0.008, type: k < 2 ? 'triangle' : 'sine', attack: dur * 0.45, pan: (k - 1.5) * 0.3, send: 1.1 });
      });
    },
    boom: function () { tone({ f: 90, to: 32, dur: 1.4, vol: 0.45, send: 0.9 }); hiss({ f: 500, to: 80, type: 'lowpass', dur: 1.1, vol: 0.16 }); },
    ui: function () { tone({ f: 660, to: 990, dur: 0.1, vol: 0.08 }); }
  };

  var api = {
    init: init,
    running: running,
    sfx: function (name) {
      if (!running() || muted) return;
      channel = channelOf(name);
      sfx[name].apply(null, Array.prototype.slice.call(arguments, 1));
    },
    setLevel: function (k, v) {
      levels[k] = v;
      if (buses[k]) buses[k].dry.gain.value = buses[k].wet.gain.value = v;
    },
    setVolume: function (v) { volume = v; if (master) master.gain.value = muted ? 0 : v; },
    setMuted: function (m) { muted = m; if (master) master.gain.value = m ? 0 : volume; },
    hush: function (paused) { if (ctx) { if (paused) ctx.suspend(); else ctx.resume(); } },
    // occasional water drops, so silence has a shape
    ambient: function (dt) {
      if (!running() || muted) return;
      dripTimer -= dt;
      if (dripTimer > 0) return;
      dripTimer = 3 + Math.random() * 7;
      var f = 900 + Math.random() * 1400;
      channel = 'hum';   // the drips are part of the background
      tone({ f: f, to: f * 1.5, dur: 0.06, vol: 0.02 + Math.random() * 0.02, pan: Math.random() * 1.6 - 0.8, send: 1.4 });
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Audio2 = api;
})(typeof window === 'undefined' ? globalThis : window);
