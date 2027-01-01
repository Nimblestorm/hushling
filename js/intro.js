/* The little movie before the title screen. A picture is a function of time: draw(g, t). */
(function (root) {
  'use strict';
  var LENGTH = 15;
  // the shots are timed on a longer reel and played faster: [seconds on screen, seconds on the reel]
  var WARP = [[0, 0], [4, 6], [5, 8.6], [7, 11.6], [8.5, 13.8], [10, 15.8], [11.5, 19], [13, 22.6], [15, 25.5]];
  function warp(t, from, to) {
    var i = 1;
    while (i < WARP.length - 1 && WARP[i][from] < t) i++;
    var a = WARP[i - 1], b = WARP[i];
    return a[to] + (b[to] - a[to]) * (t - a[from]) / (b[from] - a[from]);
  }
  var W = 1280, H = 800, TAU = Math.PI * 2;
  var HOME = { x: 640, y: 545 }, FRIEND = { x: 300, y: 500 }, BEAST = { x: 985, y: 560 }, LAMP = { x: 655, y: 640 };
  var WAKE = 10.4, CHIRP = 11.6, ANSWER = 13.8, STIR = 15.8, SETTLE = 18.4, HOP = 19.0, FINAL = 21.6, TITLE = 22.6;

  // [when, sound, ...arguments] using the game's own sounds
  var CUES = [   // on the reel's clock, converted below
    [0.1, 'swell', 130.8, 5.8], [1.0, 'twinkle', 100], [1.8, 'chime', 0, 100], [2.8, 'chime', 3, 220],
    [5.9, 'swell', 174.6, 3.2], [8.6, 'swell', 110, 3], [9.0, 'chime', 1, 160], [9.6, 'sleep'],
    [CHIRP, 'boom'], [CHIRP, 'call', 0.9, 160], [CHIRP + 0.3, 'swell', 196, 4.4], [CHIRP + 0.7, 'crystal', 1, 40], [CHIRP + 0.95, 'crystal', 3, 70],
    [ANSWER, 'reply', 75, false],
    [STIR, 'boom'], [STIR, 'wake', 250, 's'], [STIR + 0.55, 'heart', 0.9], [STIR + 1.35, 'heart', 0.7], [STIR + 2.15, 'heart', 0.5], [SETTLE, 'sleep'],
    [HOP, 'swell', 174.6, 3.6], [HOP + 1.3, 'reply', 120, true], [FINAL, 'call', 1, 160],
    [TITLE, 'boom'], [TITLE + 0.1, 'swell', 261.6, 3.5], [TITLE + 0.3, 'won']
  ];

  CUES.forEach(function (c) { c[0] = warp(c[0], 1, 0); });

  // the camera over the cave: [time, x, y, zoom], gliding from each to the next
  var SHOTS = [
    [0, 640, 530, 2.5], [8.0, 640, 530, 2.5], [10.6, 640, 505, 1.95], [CHIRP, 640, 505, 2.15], [CHIRP + 0.9, 640, 425, 1.0],
    [ANSWER - 0.3, 640, 425, 1.04], [ANSWER + 0.8, 480, 470, 1.45], [STIR - 0.1, 470, 470, 1.52], [STIR + 0.35, 850, 520, 1.85],
    [SETTLE, 830, 522, 2.05], [HOP + 0.6, 560, 500, 1.5], [FINAL, 590, 520, 1.9], [FINAL + 1.0, 640, 430, 0.9]
  ];
  function shot(t) {
    var i = 1;
    while (i < SHOTS.length - 1 && SHOTS[i][0] < t) i++;
    var a = SHOTS[i - 1], b = SHOTS[i], k = ease((t - a[0]) / (b[0] - a[0]));
    return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, z: a[3] + (b[3] - a[3]) * k };
  }

  function clamp(v) { return Math.max(0, Math.min(1, v)); }
  function ease(v) { v = clamp(v); return v * v * (3 - 2 * v); }
  // 0 before a, fading in, holding, and gone again at b
  function span(t, a, b, f) { return Math.min(ease((t - a) / (f || 0.7)), ease((b - t) / (f || 0.7))); }
  function rand(i) { var v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
  function disc(g, x, y, r) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill(); }

  function words(g, text, y, size, colour, alpha, italic) {
    if (alpha <= 0) return;
    g.save(); g.globalAlpha = alpha; g.textAlign = 'center';
    g.font = (italic ? 'italic ' : '') + size + 'px ' + (size >= 100 ? "'Nightlight Frost', " : '') + 'Nightlight, Georgia';   // presentation lettering
    g.shadowColor = 'rgba(130,190,255,.55)'; g.shadowBlur = 18;
    g.fillStyle = colour; g.fillText(text, W / 2, y);
    g.restore();
  }

  function sparkle(g, x, y, r, alpha) {
    if (alpha <= 0) return;
    g.save(); g.globalAlpha = alpha; g.fillStyle = '#ffe9b0'; g.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, d = i % 2 ? r * 0.22 : r;
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.closePath(); g.fill(); g.restore();
  }

  // the night over the mountain, in layers so the camera has depth to move through
  function layer(g, z, focusX, focusY, pull, draw) {
    var k = 1 + (z - 1) * pull, toward = clamp((z - 1) / 5);
    g.save();
    g.translate(W / 2 + (focusX - W / 2) * (1 - toward), H / 2 + (focusY - H / 2) * (1 - toward));
    g.scale(k, k); g.translate(-focusX, -focusY);
    draw();
    g.restore();
  }
  function ridge(g, colour, pts) {
    g.fillStyle = colour; g.beginPath(); g.moveTo(-200, H + 400);
    pts.forEach(function (p) { g.lineTo(p[0], p[1]); });
    g.lineTo(W + 200, H + 400); g.closePath(); g.fill();
  }
  function sky(g, t, alpha) {
    if (alpha <= 0) return;
    var rise = 330 * (1 - ease(t / 5.5));                   // the camera tilts down from the stars
    var dive = ease((t - 5.9) / 2.6), z = 1 + 0.05 * ease(t / 6) + 15 * dive * dive;
    g.save(); g.globalAlpha = alpha;
    var grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#03041a'); grad.addColorStop(1, '#1a2a5c');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    layer(g, z, LAMP.x, LAMP.y, 0.06, function () {
      for (var i = 0; i < 220; i++) {
        var tw = 0.4 + 0.6 * Math.abs(Math.sin(t * (0.6 + rand(i + 9)) + i));
        g.globalAlpha = alpha * tw; g.fillStyle = i % 7 ? '#cfe2ff' : '#ffe9b0';
        disc(g, rand(i) * W * 1.2 - 128, rand(i + 500) * 900 - 300 + rise * 0.4, 0.7 + rand(i + 1000) * 1.6);
      }
      g.globalAlpha = alpha;
      var mx = 1170, my = 135 + rise * 0.2;
      var halo = g.createRadialGradient(mx, my, 20, mx, my, 190);
      halo.addColorStop(0, 'rgba(190,215,255,.35)'); halo.addColorStop(1, 'rgba(190,215,255,0)');
      g.fillStyle = halo; disc(g, mx, my, 190);
      g.fillStyle = '#e8f0ff'; disc(g, mx, my, 34);
      var s = (t - 1.0) / 1.3;
      if (s > 0 && s < 1) {
        var x = 120 + s * 860, y = 60 + s * 190;
        var tail = g.createLinearGradient(x - 220, y - 49, x, y);
        tail.addColorStop(0, 'rgba(255,233,176,0)'); tail.addColorStop(1, 'rgba(255,233,176,.95)');
        g.strokeStyle = tail; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x - 220, y - 49); g.lineTo(x, y); g.stroke();
        sparkle(g, x, y, 14, alpha);
      }
    });
    layer(g, z, LAMP.x, LAMP.y, 0.4, function () {
      ridge(g, '#101a40', [[-200, 700], [120, 560], [300, 640], [520, 520], [760, 640], [960, 500], [1150, 620], [1480, 540]].map(function (p) { return [p[0], p[1] + rise * 0.7]; }));
    });
    layer(g, z, LAMP.x, LAMP.y, 1, function () {
      ridge(g, '#050817', [[-200, 760], [230, 590], [380, 660], [650, 470], [850, 630], [1010, 560], [W + 200, 720]].map(function (p) { return [p[0], p[1] + rise]; }));
      var ly = LAMP.y + rise;
      var warm = g.createRadialGradient(LAMP.x, ly, 1, LAMP.x, ly, 34);
      warm.addColorStop(0, 'rgba(255,190,100,.95)'); warm.addColorStop(1, 'rgba(255,160,70,0)');
      g.fillStyle = warm; disc(g, LAMP.x, ly, 34);
    });
    // falling into the lamplight
    g.globalAlpha = alpha * ease((t - 7.3) / 0.9) * 0.55;
    g.fillStyle = '#ffb45e'; g.fillRect(0, 0, W, H);
    g.restore();
  }

  // near things, dust and shade: what makes the cave feel deep
  function depth(g, t, cam, alpha) {
    if (alpha <= 0) return;
    g.save();
    var shift = (cam.x - 640) * -0.55, grow = 1 + (cam.z - 1) * 0.35;
    g.translate(W / 2 + shift, H / 2); g.scale(grow, grow); g.translate(-W / 2, -H / 2);
    g.globalAlpha = alpha; g.fillStyle = '#02030a'; g.strokeStyle = 'rgba(110,160,235,.22)'; g.lineWidth = 2;
    [[-120, 90, 260, 1], [150, 90, 110, 1], [1090, 90, 150, 1], [1330, 90, 300, 1], [-60, 710, 230, -1], [1300, 710, 200, -1], [1060, 710, 90, -1]].forEach(function (s) {
      g.beginPath(); g.moveTo(s[0] - s[2] * 0.42, s[1] - 120 * s[3]); g.lineTo(s[0], s[1] + s[2] * 0.75 * s[3]);
      g.lineTo(s[0] + s[2] * 0.42, s[1] - 120 * s[3]); g.closePath(); g.fill(); g.stroke();
    });
    g.restore();
    g.save(); g.fillStyle = '#bcd6ff';
    for (var i = 0; i < 70; i++) {
      var far = 0.4 + rand(i + 40);
      var x = ((rand(i + 7) * 1400 + t * 9 * far - (cam.x - 640) * far) % 1400 + 1400) % 1400 - 60;
      var y = ((rand(i + 90) * 800 - t * 7 * far) % 800 + 800) % 800;
      g.globalAlpha = alpha * 0.28 * Math.abs(Math.sin(t * 0.8 + i));
      disc(g, x, y, 1.2 * far * cam.z);
    }
    g.restore();
  }

  // the cave is only there once the chirp has reached it
  var WALL = [[70, 250], [170, 205], [250, 230], [300, 320], [330, 225], [455, 175], [520, 190], [560, 285], [590, 180], [760, 165], [800, 250], [835, 185],
    [990, 210], [1060, 320], [1180, 290], [1215, 440], [1140, 520], [1190, 640], [1060, 690], [860, 650], [760, 700], [560, 690], [455, 645],
    [380, 540], [225, 535], [200, 650], [90, 610], [115, 430], [55, 360], [70, 250]];

  function seen(t, x, y) {
    var age = t - CHIRP - Math.hypot(x - HOME.x, y - HOME.y) / 520;
    return age <= 0 ? 0 : Math.max(0.28, 1 - age / 5) * ease(age / 0.15);
  }
  function walls(g, t, alpha) {
    g.save(); g.lineCap = 'round'; g.shadowColor = '#7db8ff'; g.shadowBlur = 10;
    for (var i = 1; i < WALL.length; i++) {
      var a = WALL[i - 1], b = WALL[i];
      for (var k = 0; k < 4; k++) {
        var x0 = a[0] + (b[0] - a[0]) * k / 4, y0 = a[1] + (b[1] - a[1]) * k / 4;
        var x1 = a[0] + (b[0] - a[0]) * (k + 1) / 4, y1 = a[1] + (b[1] - a[1]) * (k + 1) / 4;
        var v = seen(t, (x0 + x1) / 2, (y0 + y1) / 2) * alpha;
        if (v <= 0) continue;
        g.globalAlpha = v; g.strokeStyle = '#9cc8ff'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
    }
    [[190, 600, 34], [228, 612, 22], [1105, 640, 28], [860, 625, 18]].forEach(function (c) {
      var v = seen(t, c[0], c[1]) * alpha;
      if (v <= 0) return;
      g.globalAlpha = v; g.fillStyle = 'rgba(150,130,255,.35)'; g.strokeStyle = '#cfc2ff'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(c[0] - c[2] * 0.4, c[1]); g.lineTo(c[0], c[1] - c[2] * 1.6); g.lineTo(c[0] + c[2] * 0.4, c[1]); g.closePath(); g.fill(); g.stroke();
    });
    g.restore();
  }

  function rings(g, t, when, x, y, colour, alpha) {
    g.save(); g.strokeStyle = colour;
    for (var i = 0; i < 3; i++) {
      var age = t - when - i * 0.16;
      if (age <= 0 || age > 1.8) continue;
      g.globalAlpha = (1 - age / 1.8) * (0.8 - i * 0.22) * alpha; g.lineWidth = 5 - i;
      g.beginPath(); g.arc(x, y, 20 + age * 520, 0, TAU); g.stroke();
    }
    g.restore();
  }

  // the Hushlings and the sleeper, all drawn with the game's own art
  function cave(g, t, alpha) {
    if (alpha <= 0) return;
    var S = root.Sprites;
    var stirred = t > STIR && t < SETTLE;
    walls(g, t, alpha);

    var beast = seen(t, BEAST.x, BEAST.y) * alpha;
    if (beast > 0) {
      g.save(); g.translate(BEAST.x, BEAST.y); g.scale(3.2, 3.2);
      S.hunter(g, 's', 0, 0, -1, stirred ? 'wake' : 'sleep', t, Math.max(beast, stirred ? 0.95 : 0.55 * alpha), false);
      g.restore();
      if (stirred) { g.save(); g.globalAlpha = alpha; g.fillStyle = '#ffd2c8'; g.font = 'bold 40px Georgia'; g.textAlign = 'center'; g.fillText('!', BEAST.x, BEAST.y - 75); g.restore(); }
      else if (t < TITLE) for (var i = 0; i < 3; i++) {
        var z = (t * 0.45 + i / 3) % 1;
        g.save(); g.globalAlpha = beast * (1 - z); g.fillStyle = '#cfc2ff'; g.font = (18 + z * 16) + 'px Georgia';
        g.fillText('z', BEAST.x + 40 + z * 45, BEAST.y - 45 - z * 75); g.restore();
      }
    }

    // the friend, who answers and then hops down to say hello
    var hop = ease((t - HOP) / 1.5);
    var fx = FRIEND.x + (HOME.x - 92 - FRIEND.x) * hop, fy = FRIEND.y + (HOME.y - FRIEND.y) * hop - Math.abs(Math.sin(hop * Math.PI * 3)) * 40 * (hop < 1 ? 1 : 0);
    var fa = Math.max(seen(t, FRIEND.x, FRIEND.y), ease((t - ANSWER) / 0.2)) * alpha;
    if (fa > 0) S.hushling(g, fx, fy, { time: t + 1.3, scale: 2.2, alpha: fa, face: 1, fur: '#ffd9a0', glow: 'rgba(255,205,130,.35)',
      moving: hop > 0 && hop < 1, sneaking: stirred, perk: t > ANSWER && t < ANSWER + 0.8 ? 1 : 0 });

    S.nest(g, HOME.x, HOME.y + 8, t);
    g.save(); g.translate(HOME.x, HOME.y + 14); g.scale(2.4, 2.4); S.nest(g, 0, 0, t); g.restore();
    var awake = t > WAKE;
    var perk = (t > CHIRP && t < CHIRP + 0.8) || (t > FINAL && t < FINAL + 0.8) ? 1 : awake && t < CHIRP ? 0.6 * ease((t - WAKE) / 0.5) : 0;
    g.save(); g.globalAlpha = alpha;
    S.hushling(g, HOME.x, HOME.y - 6, { time: t, scale: 2.8, alpha: alpha, face: stirred ? 1 : t > ANSWER ? -1 : 1, perk: perk,
      sneaking: stirred || !awake, open: stirred });
    g.restore();
    if (!awake) for (var j = 0; j < 3; j++) {
      var q = (t * 0.5 + j / 3) % 1;
      g.save(); g.globalAlpha = alpha * (1 - q); g.fillStyle = '#bfe4ff'; g.font = (16 + q * 14) + 'px Georgia';
      g.fillText('z', HOME.x + 36 + q * 40, HOME.y - 40 - q * 70); g.restore();
    }
    if (hop >= 1) [0, 1, 2].forEach(function (k) {
      var age = t - HOP - 1.5 - k * 0.22;
      if (age > 0) sparkle(g, HOME.x - 46 + (k - 1) * 34, HOME.y - 80 - age * 30, 9, Math.max(0, 1 - age / 1.4) * alpha);
    });

    rings(g, t, CHIRP, HOME.x, HOME.y - 10, '#bfe4ff', alpha);
    rings(g, t, ANSWER, FRIEND.x, FRIEND.y, '#ffd996', alpha * 0.8);
    rings(g, t, FINAL, HOME.x, HOME.y - 10, '#bfe4ff', alpha);
  }

  function inShot(g, cam, shake, paint) {
    g.save();
    g.translate(W / 2 + shake, H / 2 + shake * 0.6); g.scale(cam.z, cam.z); g.translate(-cam.x, -cam.y);
    paint();
    g.restore();
  }
  function shade(g, inner, colour) {
    var v = g.createRadialGradient(W / 2, H / 2, inner, W / 2, H / 2, 780);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, colour);
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  function bars(g, amount) {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, 90 * amount); g.fillRect(0, H - 90 * amount, W, 90 * amount + 1);
  }

  // before anything is pressed: the Hushling asleep, waiting
  function waiting(g, clock) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#000004'; g.fillRect(0, 0, W, H);
    inShot(g, { x: 640, y: 535, z: 1.5 + 0.04 * Math.sin(clock * 0.6) }, 0, function () { cave(g, clock % 4, 1); });
    shade(g, 180, 'rgba(0,0,8,.85)');
    words(g, 'press any key', 700, 24, '#cfe2ff', 0.5 + 0.3 * Math.sin(clock * 2.5), true);
  }

  function draw(g, seconds) {
    var t = warp(seconds, 0, 1);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#000004'; g.fillRect(0, 0, W, H);
    var inCave = span(t, 7.9, TITLE + 0.3, 0.9);
    var cam = shot(t);
    var shake = t > STIR && t < STIR + 0.9 ? Math.sin(t * 70) * 14 * (1 - (t - STIR) / 0.9) : 0;

    sky(g, t, 1 - ease((t - 7.9) / 0.8));
    if (inCave > 0) {
      inShot(g, cam, shake, function () { cave(g, t, inCave); });
      depth(g, t, cam, inCave);
      shade(g, 260, 'rgba(0,0,8,.8)');
    }
    var danger = span(t, STIR, SETTLE + 0.4, 0.3);
    if (danger > 0) { g.save(); g.globalAlpha = danger * (0.75 + 0.25 * Math.sin((t - STIR) * 7.8)); shade(g, 220, 'rgba(150,10,20,.6)'); g.restore(); }
    words(g, 'hush...', 650, 34, '#ffe2ad', span(t, STIR + 0.6, SETTLE + 0.3, 0.35), true);

    var first = span(t, 1.6, 6.0, 0.9);
    words(g, 'Presented by', 250, 28, '#cfe2ff', first, true);
    words(g, 'Starstruck Digital Entertainment', 320, 62, '#f2f7ff', first, false);
    sparkle(g, 150, 275, 17, first * Math.abs(Math.sin(t * 3)));
    sparkle(g, 1135, 338, 13, first * Math.abs(Math.cos(t * 2.4)));
    words(g, 'From Nimble Studios', 195, 52, '#f2f7ff', span(t, 8.2, 12.4), false);

    var title = ease((t - TITLE) / 1.1);
    if (title > 0) {
      rings(g, t, TITLE, W / 2, 380, '#bfe4ff', 1);
      g.save(); g.translate(W / 2, 390); g.scale(1.14 - 0.14 * title, 1.14 - 0.14 * title); g.translate(-W / 2, -390);
      words(g, 'Hushling', 390, 108, '#e8f2ff', title, false);
      g.restore();
      words(g, 'you see only by the sound you make', 462, 28, '#cfe2ff', ease((t - TITLE - 0.7) / 0.9), true);
    }

    bars(g, ease(t / 1.2) * (1 - ease((t - TITLE) / 1.2)));
  }

  var api = { LENGTH: LENGTH, CUES: CUES, draw: draw, waiting: waiting };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Intro = api;
})(this);
