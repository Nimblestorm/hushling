/* Screens, input and the main loop. */
(function () {
  'use strict';
  var G = window.Game, A = window.Audio2, S = window.Settings, Mem = window.Memories, Coach = window.Coach;
  var $ = function (id) { return document.getElementById(id); };
  var renderer;
  try { renderer = new window.Renderer($('gl'), $('fx')); }
  catch (e) { $('fatal').textContent = e.message; $('fatal').classList.remove('hidden'); return; }

  var storage;
  try { storage = window.localStorage; } catch (e) { storage = { getItem: function () { return null; }, setItem: function () {} }; }
  var web = location.hostname !== 'hushling.game';   // the Windows version serves itself from there
  var settings = S.load(storage, web);
  var journey = new window.Journey(storage);
  journey.assists = settings.assists;

  var MENUS = ['movie', 'title', 'confirm', 'pause', 'settings', 'map', 'ending', 'achievements', 'credits-screen'];
  var screen = 'title', from = 'title', world = null;
  var held = {}, tapped = {}, needRelease = false, aim = null, charge = null, pendingCall = null, capture = null, padBefore = [], stickOut = false;
  var padAim = null, padDevice = null, aimStick = window.Input.aimer(), mouse = null, sendHeld = false, humHeld = false, heading = { x: 1, y: 0 };
  var caughtTimer = 0, fade = 1, perk = 0, hintTimer = 0, ticks = 0, nearItem = null;
  var endClock = 0, endShown = 0;   // the ending: time since the bell came home, and when its card appeared
  var mapClose = false;
  var rolled = 0, ROLL_SPEED = 45, ROLL_HEIGHT = 700;   // the credits: seconds shown, stage pixels a second
  var usingPad = false;   // which names to show: the device last touched
  var demo = null, titleClock = 0, TITLE_SECONDS = 8;
  var Intro = window.Intro, movieG = $('movie-art').getContext('2d'), movie = { playing: false, t: 0, cue: 0 }, swallowed = {};

  function endDemo() {
    demo = null; titleClock = 0;
    renderer.reset();
    if (screen === 'title') { $('gl').style.visibility = $('fx').style.visibility = 'hidden'; }
  }
  function titleTick() {
    titleClock += G.DT;
    if (!demo) {
      if (titleClock < TITLE_SECONDS) return;
      demo = window.Demo.create(); fade = 0;
      renderer.reset();
      $('gl').style.visibility = $('fx').style.visibility = '';
    }
    demo.tick();
    demo.world.events.length = 0;   // the demo is silent
    var glow = renderer.longGlow;   // like the other assists, "longer glow" is not for the demo
    renderer.longGlow = false; renderer.absorb(demo.world.fields); renderer.longGlow = glow;
    fade = Math.min(1, fade + G.DT * 2);
    if (demo.done) endDemo();
  }

  // the intro movie: the first press starts it (and lets the browser play sound), the next skips it
  function advanceMovie() {
    A.init();
    if (movie.playing) show('title');
    else movie = { playing: true, t: 0, cue: 0 };
  }
  function movieTick() {
    movie.t += G.DT;
    if (!movie.playing) return;
    for (var c; (c = Intro.CUES[movie.cue]) && movie.t >= c[0]; movie.cue++) A.sfx.apply(A, c.slice(1));
    if (movie.t >= Intro.LENGTH) show('title');
  }

  function hint(text, secs) { $('hud-hint').textContent = text; $('hud-hint').style.opacity = 1; hintTimer = secs; }

  /* ------------------------------------------------ settings */
  function apply() {
    A.setVolume(settings.volume / 100); A.setMuted(settings.muted);
    Object.keys(settings.levels).forEach(function (k) { A.setLevel(k, settings.levels[k] / 100); });
    renderer.longGlow = settings.assists.glow;
    $('stage').classList.toggle('calm', settings.calm);
    $('stage').classList.toggle('contrast', settings.contrast);
  }
  function changed() { apply(); S.save(storage, settings); drawSettings(); }
  var keyName = Coach.keyName;
  function name(action) { return Coach.label(action, settings, usingPad); }
  function device(pad) { if (usingPad !== pad) { usingPad = pad; drawKeys(); } }
  // a gamepad in hand feels the creatures; pads and browsers without motors ignore this
  function buzz(event) {
    var shake = window.Input.rumble(event), motor = padDevice && padDevice.vibrationActuator;
    if (!shake || !motor || !usingPad || !settings.rumble) return;
    var done = motor.playEffect('dual-rumble', { duration: shake.duration, strongMagnitude: shake.strong, weakMagnitude: shake.weak });
    if (done) done.catch(function () { /* this pad cannot */ });
  }
  var TOGGLES = [
    ['sound', function () { return !settings.muted; }, function () { settings.muted = !settings.muted; }],
    ['calmer light', function () { return settings.calm; }, function () { settings.calm = !settings.calm; }],
    ['high contrast', function () { return settings.contrast; }, function () { settings.contrast = !settings.contrast; }],
    ['sound captions', function () { return settings.captions; }, function () { settings.captions = !settings.captions; }],
    ['slower hunters', function () { return settings.assists.slow; }, function () { settings.assists.slow = !settings.assists.slow; }],
    ['weaker hearing', function () { return settings.assists.dull; }, function () { settings.assists.dull = !settings.assists.dull; }],
    ['longer glow', function () { return settings.assists.glow; }, function () { settings.assists.glow = !settings.assists.glow; }],
    ['rumble', function () { return settings.rumble; }, function () { settings.rumble = !settings.rumble; buzz('wake'); }]
  ];
  function button(box, id, text, on, click) {
    var b = document.createElement('button');
    b.id = id; b.textContent = text; b.classList.toggle('on', on); b.onclick = click;
    box.appendChild(b);
  }
  function drawSettings() {
    var focused = document.activeElement && document.activeElement.id;
    ['toggles', 'keys', 'buttons'].forEach(function (id) { $(id).textContent = ''; });
    $('volume').value = settings.volume;
    Object.keys(settings.levels).forEach(function (k) { $('level-' + k).value = settings.levels[k]; });
    TOGGLES.forEach(function (t, i) {
      button($('toggles'), 'toggle-' + i, t[0] + ': ' + (t[1]() ? 'on' : 'off'), t[1](), function () { t[2](); changed(); });
    });
    Object.keys(settings.keys).forEach(function (a) {
      var waiting = capture && capture.kind === 'key' && capture.action === a;
      button($('keys'), 'key-' + a, a + ': ' + (waiting ? 'press a key…' : settings.keys[a].map(keyName).join(' / ')), !!waiting,
        function () { capture = { kind: 'key', action: a }; drawSettings(); });
    });
    Object.keys(settings.pad).forEach(function (a) {
      var waiting = capture && capture.kind === 'pad' && capture.action === a;
      button($('buttons'), 'pad-' + a, a + ': ' + (waiting ? 'press a button…' : Coach.label(a, settings, true)), !!waiting,
        function () { capture = { kind: 'pad', action: a }; drawSettings(); });
    });
    if (focused && $(focused)) $(focused).focus({ preventScroll: true });
    drawKeys();
  }
  function drawKeys() {
    var list = [[name('call'), 'call (hold = louder)'], [name('creep'), 'creep']];
    if (journey.data.has.pebble) list.push([name('send'), 'throw']);
    if (journey.data.has.hum) list.push([name('hum'), 'hum']);
    list.push([name('map'), 'map'], [usingPad ? name('pause') : 'Esc', 'pause']);
    if (!usingPad) list.push(['M', 'mute']);
    var box = $('hud-keys');
    box.textContent = '';
    list.forEach(function (item) {
      var span = document.createElement('span'), kbd = document.createElement('kbd');
      kbd.textContent = item[0]; span.appendChild(kbd); span.appendChild(document.createTextNode(' ' + item[1]));
      box.appendChild(span);
    });
  }
  function setVolume(v) { settings.volume = Math.max(0, Math.min(100, v)); $('volume').value = settings.volume; apply(); S.save(storage, settings); }
  $('volume').addEventListener('input', function () { setVolume(+this.value); });
  function setLevel(k, v) { settings.levels[k] = Math.max(0, Math.min(100, v)); $('level-' + k).value = settings.levels[k]; apply(); S.save(storage, settings); }
  Object.keys(settings.levels).forEach(function (k) {
    $('level-' + k).addEventListener('input', function () { setLevel(k, +this.value); });
  });

  /* ------------------------------------------------ screens */
  // up from below the window, then resting with the last of it in view
  function roll(dt) {
    rolled += dt;
    var end = Math.min(0, ROLL_HEIGHT - $('roll').offsetHeight);
    $('roll').style.transform = 'translateY(' + Math.max(end, ROLL_HEIGHT - rolled * ROLL_SPEED) + 'px)';
  }
  function show(name) {
    if (demo) endDemo();
    titleClock = 0;
    screen = name;
    Array.prototype.forEach.call(document.querySelectorAll('.form-note'), function (n) { n.textContent = ''; });
    MENUS.forEach(function (s) { $(s).classList.toggle('hidden', s !== name); });
    var inGame = name === 'play' || name === 'pause' || name === 'ending';
    if (name === 'ending') endShown = performance.now();
    $('hud').classList.toggle('hidden', !inGame);
    $('gl').style.visibility = inGame ? '' : 'hidden';
    $('fx').style.visibility = inGame || name === 'map' ? '' : 'hidden';
    $('btn-continue').classList.toggle('hidden', !journey.hasSave());
    $('caught').classList.toggle('hidden', !(name === 'play' && world && world.state === 'caught'));
    held = {}; tapped = {}; charge = null; pendingCall = null; capture = null; needRelease = true;
    // whatever closed a menu must be let go before it can throw or hum
    sendHeld = humHeld = true;
    // menus take focus, so Enter, Space or a gamepad works without a mouse
    if (name === 'credits-screen') { rolled = 0; roll(0); }
    var first = name !== 'play' && $(name).querySelector('button:not(.hidden)');
    if (first) first.focus({ preventScroll: true });
    else if (document.activeElement) document.activeElement.blur();
    render();
  }
  function open(next) {
    world = next;
    renderer.reset();
    fade = 0; caughtTimer = 0; nearItem = null; aim = null; padAim = null;
    $('caught').classList.add('hidden');
    $('hud-level').textContent = world.def.name;
    $('hud-count').textContent = '';
    if (world.def.hint) hint(say(world.def.hint), 7);
    else if (Coach.mapNudge(journey.data)) { journey.data.has.nudged = true; hint(say('{map}: see where you have been'), 6); }
    pouch(); drawKeys();
  }
  // hints name actions in braces, so they follow the player's own bindings
  function say(text) {
    return text.replace(/\{(\w+)\}/g, function (all, a) { return settings.keys[a] ? name(a) : all; });
  }
  function pouch() {
    $('hud-pebbles').textContent = journey.data.has.pebble || world.pebbleCount ? '● '.repeat(world.pebbleCount).trim() || 'no pebbles' : '';
  }
  // where a thrown pebble goes: right stick, else the mouse, else the way you last walked
  function target(s) {
    var p = world.player;
    if (padAim) return { x: p.x + padAim.x * padAim.reach * 110, y: p.y + padAim.y * padAim.reach * 110 };
    if (mouse) return mouse;
    return { x: p.x + heading.x * 80, y: p.y + heading.y * 80 };
  }
  function start(isNew) {
    A.init(); A.hush(false); A.sfx('ui');
    if (isNew) { journey.reset(); journey.data.has.lesson = 0; }
    endClock = 0;
    open(journey.enter());
    show('play');
  }
  function pause() { journey.save(); show('pause'); A.hush(true); }
  function resume() { A.hush(false); show('play'); }
  function openMap() { from = screen; journey.data.has.mapped = true; journey.hear(world); show('map'); A.hush(true); }
  function openSettings() { from = screen; show('settings'); drawSettings(); $('btn-back').focus(); }
  // a call made just as the card appears must not dismiss it unread
  function settled() { return screen !== 'ending' || performance.now() - endShown > 1200; }
  function goBack() {
    if (screen === 'ending') { if (settled()) resume(); return; }
    if (screen === 'pause' || (screen === 'map' && from === 'play')) resume();
    else if (screen === 'map' || screen === 'settings') show(from);
    else if (screen === 'confirm' || screen === 'achievements' || screen === 'credits-screen') show('title');
  }
  $('btn-continue').onclick = function () { start(false); };
  $('btn-new').onclick = function () { if (journey.hasSave()) show('confirm'); else start(true); };
  $('btn-over').onclick = function () { start(true); };
  $('btn-keep').onclick = goBack;
  $('btn-options').onclick = openSettings;
  $('btn-achievements').onclick = function () { show('achievements'); };
  $('btn-ach-back').onclick = goBack;
  $('btn-credits').onclick = function () { show('credits-screen'); };
  $('btn-credits-back').onclick = goBack;
  // the Windows app hands the address to the real browser; a page opens its own tab
  function openForm() {
    var url = window.Feedback.url($('version').textContent, world ? world.def.name : '');
    var note = $(screen).querySelector('.form-note');
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage('open:' + url);
      note.textContent = 'the form is opening in your browser';
      return;
    }
    var tab = window.open(url, '_blank');
    if (tab) { tab.opener = null; note.textContent = 'the form opened in a new tab'; return; }
    // a gamepad press does not count as a click, so the browser may refuse the tab
    note.textContent = 'your browser kept it shut: ';
    var link = document.createElement('a');
    link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'open the form';
    note.appendChild(link);
  }
  $('btn-report').onclick = openForm;
  $('btn-feedback').onclick = openForm;
  $('btn-resume').onclick = resume;
  $('btn-map').onclick = openMap;
  $('btn-settings').onclick = openSettings;
  // the first trip back to the title after the bell is home goes by way of the credits
  $('btn-quit').onclick = function () {
    var due = journey.data.has.creditsDue;
    A.hush(false); delete journey.data.has.creditsDue; journey.save(); world = null;
    show(due ? 'credits-screen' : 'title');
  };
  $('btn-back').onclick = goBack;
  $('btn-explore').onclick = goBack;
  $('btn-end-title').onclick = function () { if (settled()) $('btn-quit').onclick(); };
  $('btn-reset-controls').onclick = function () { capture = null; S.resetControls(settings); changed(); };
  $('btn-map-back').onclick = goBack;
  $('btn-map-zoom').onclick = function () { mapClose = !mapClose; this.textContent = mapClose ? 'Whole map' : 'Closer'; render(); };

  /* ------------------------------------------------ keyboard and gamepad */
  function is(action, code) { return settings.keys[action].indexOf(code) >= 0; }
  // Ctrl and Alt shortcuts belong to the browser unless the player has bound that modifier
  function usesModifier(name) {
    return Object.keys(settings.keys).some(function (a) { return settings.keys[a].some(function (c) { return c.indexOf(name) === 0; }); });
  }
  window.addEventListener('keydown', function (e) {
    var c = e.code;
    device(false);
    if (screen === 'movie') {
      // leave browser shortcuts (reload, full screen, tools) alone
      if (e.metaKey || e.ctrlKey || e.altKey || /^F\d/.test(c)) return;
      e.preventDefault(); swallowed[c] = true;
      if (!e.repeat) advanceMovie();
      return;
    }
    // the key that skipped the movie must not also press the button under it
    if (swallowed[c]) { e.preventDefault(); return; }
    if (capture && c === 'Escape') { e.preventDefault(); capture = null; drawSettings(); return; }
    // before the modifier guard, so that Ctrl and Alt can themselves be bound
    if (capture && capture.kind === 'key') {
      if (e.metaKey) return;
      e.preventDefault();
      if (e.repeat) return;
      var refused = web && c.indexOf('Control') === 0;
      S.bindKey(settings, capture.action, c, web);
      capture = null; changed();
      $('bind-note').textContent = refused ? 'the browser keeps Ctrl for itself' : '';
      return;
    }
    if (e.metaKey || (e.ctrlKey && !usesModifier('Control')) || (e.altKey && !usesModifier('Alt'))) return;
    // a held Enter or Space must not click the menu button that has just taken focus
    if (e.repeat && screen !== 'play' && /^(Enter|NumpadEnter|Space)$/.test(c)) e.preventDefault();
    if (!world || screen === 'play') A.init();   // init resumes audio, which must stay silent on pause
    if (c === 'KeyM') { settings.muted = !settings.muted; changed(); return; }
    // in menus these keys work the focused control, whatever they are bound to
    var menuKey = /^(Enter|NumpadEnter|Space|Tab|Arrow)/.test(c);
    if (screen === 'play') {
      if (/^(Arrow|Space|Tab|Control|Alt)/.test(c) || e.ctrlKey || e.altKey) e.preventDefault();
      if (e.repeat) return;
      if (c === 'Escape' || is('pause', c)) { e.preventDefault(); pause(); }
      else if (is('map', c)) { e.preventDefault(); openMap(); }
      else { held[c] = tapped[c] = true;
        // walking takes the aim back from the mouse; calling or creeping does not
        if (['up', 'down', 'left', 'right'].some(function (a) { return is(a, c); })) mouse = null;
      }
    } else if (c === 'Escape' || (!menuKey && is('pause', c)) || (screen === 'map' && is('map', c) && (!menuKey || c === 'Tab'))) {
      e.preventDefault();
      if (!e.repeat) goBack();
    }
  });
  window.addEventListener('keyup', function (e) {
    if (swallowed[e.code]) { e.preventDefault(); delete swallowed[e.code]; }
    if (/^Alt/.test(e.code)) e.preventDefault();   // or the browser takes focus for its menu
    delete held[e.code];
  });
  function cell(e) {
    var r = $('fx').getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * 320, y: (e.clientY - r.top) / r.height * 200 };
  }
  window.addEventListener('pointermove', function (e) { mouse = cell(e); });
  window.addEventListener('pointerdown', function (e) {
    device(false);
    if (screen === 'movie') { e.preventDefault(); advanceMovie(); return; }
    if (!world || screen === 'play') A.init();
    if (screen === 'play' && e.button === 2) { mouse = cell(e); tapped.mouse = true; }
  });
  window.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // With Ctrl bound, Ctrl+W (creep and up) closes the tab and cannot be blocked, so ask first
  window.addEventListener('beforeunload', function (e) {
    if (screen !== 'play' || !usesModifier('Control')) return;
    journey.save();
    e.preventDefault(); e.returnValue = '';
  });
  window.addEventListener('pagehide', function () {
    if (!world) return;
    journey.hear(world); journey.save();
  });
  window.addEventListener('blur', function () { if (screen === 'play') pause(); });

  function focusStep(d) {
    var list = Array.prototype.filter.call($(screen).querySelectorAll('button, input'), function (b) { return !b.classList.contains('hidden'); });
    var i = list.indexOf(document.activeElement);
    if (i < 0) i = d > 0 ? -1 : list.length;
    list[(i + d + list.length) % list.length].focus({ preventScroll: true });
  }
  // the left stick as menu presses: one per push, ready again once it is back near the centre
  function flick(axes) {
    var x = axes[0] || 0, y = axes[1] || 0, far = Math.max(Math.abs(x), Math.abs(y));
    if (far < 0.25) stickOut = false;
    if (stickOut || far < 0.5) return null;
    stickOut = true;
    return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
  }
  function pollPad() {
    var all = [];
    // a blocked iframe throws here; play on without a gamepad
    try { if (navigator.getGamepads) all = navigator.getGamepads(); } catch (e) { /* no gamepad */ }
    var p = Array.prototype.filter.call(all, Boolean)[0];
    padDevice = p || null;
    if (!p) { padBefore = []; stickOut = false; return null; }
    var pad = { axes: p.axes.slice(), buttons: Array.prototype.map.call(p.buttons, function (b) { return b.pressed; }) };
    var hit = function (i) { return pad.buttons[i] && !padBefore[i]; };
    var stick = flick(pad.axes);
    // a pad in use takes the aim back from a mouse that was left lying on the page
    if (window.Input.active(pad)) { mouse = null; device(true); }
    // Start cancels too, except when choosing the pause button, which is Start by default
    var choosingPause = capture && capture.kind === 'pad' && capture.action === 'pause';
    if (screen === 'movie') { if (pad.buttons.some(function (b, i) { return hit(i); })) advanceMovie(); }
    else if (capture && (hit(1) || (hit(9) && !choosingPause))) { capture = null; drawSettings(); }
    else if (capture && capture.kind === 'pad') {
      for (var i = 0; i < pad.buttons.length; i++) if (hit(i)) { S.bindButton(settings, capture.action, i); capture = null; changed(); break; }
    } else if (screen === 'play') {
      if (hit(settings.pad.pause)) pause();
      else if (hit(settings.pad.map)) openMap();
    } else {
      var up = hit(12) || stick === 'up', down = hit(13) || stick === 'down';
      var left = hit(14) || stick === 'left', right = hit(15) || stick === 'right';
      var on = document.activeElement, by = right ? 5 : -5;
      if (on.type === 'range' && (left || right)) {
        if (on === $('volume')) setVolume(settings.volume + by);
        else setLevel(on.id.slice(6), settings.levels[on.id.slice(6)] + by);
      }
      else if (up || left) focusStep(-1);
      else if (down || right) focusStep(1);
      else if (hit(0) && $(screen).contains(document.activeElement)) document.activeElement.click();
      else if (hit(1) || hit(settings.pad.pause) || (screen === 'map' && hit(settings.pad.map))) goBack();
    }
    padBefore = pad.buttons;
    return pad;
  }

  /* ------------------------------------------------ play */
  var GIFTS = {
    pebble: 'a pouch of singing pebbles. {send} or right click to throw one',
    padPebble: 'a pouch of singing pebbles. {send} to throw one, right stick to aim',
    hum: 'you learn to hum, low. {hum}. it slips through thin walls'
  };
  function handleEvents() {
    var p = world.player;
    world.events.forEach(function (e) {
      buzz(e.type);
      if (settings.captions) { var words = window.Cues.caption(e, p); if (words) hint(words, 2.5); }
      if (e.type === 'call') { A.sfx('call', e.power, e.x); perk = 0.4 + e.power * 0.6; }
      else if (e.type === 'step') A.sfx('step', e.ground, p.x);
      else if (e.type === 'thud') A.sfx('thud', e.x, e.kind, Math.hypot(e.x - p.x, e.y - p.y));
      else if (e.type === 'wake') A.sfx('wake', e.x, e.kind);
      else if (e.type === 'stir' || e.type === 'twinkle') A.sfx(e.type, e.x);
      else if (e.type === 'pickup') { A.sfx('pickup'); hint(e.precious ? say('too precious for the satchel. carry it home. {map} shows the way') : 'into the satchel', e.precious ? 8 : 4); }
      else if (e.type === 'home') { A.sfx('won'); journey.note(world); hint(Mem.lines[e.item] || 'home', 8); if (e.item === 'bell') endClock = G.DT; }
      else if (e.type === 'bell') A.sfx('chime', 4, e.x);
      else if (e.type === 'hum') {
        A.sfx('hum', e.x); perk = 1;
        var told = Coach.hummed(world, journey.data.has);
        if (told) hint(told, 6);
        journey.save();
      }
      else if (e.type === 'roar') A.sfx('roar', e.x, Math.hypot(e.x - p.x, e.y - p.y));
      else if (e.type === 'gift') { A.sfx('pickup'); journey.note(world); world.has = journey.data.has; pouch(); drawKeys(); hint(say(usingPad && e.gift === 'pebble' ? GIFTS.padPebble : GIFTS[e.gift]), 8); }
      else if (e.type === 'throw') { A.sfx('throw'); pouch(); }
      else if (e.type === 'caught') { A.sfx('caught'); caughtTimer = 0.9; journey.save(); $('caught').classList.remove('hidden'); }
      else if (e.type === 'crystal') A.sfx('crystal', e.i, e.x);
      else if (e.type === 'pebble') A.sfx('pebble', e.n, e.x);
      else A.sfx(e.type);
    });
    world.events.length = 0;
  }
  function prompt() { return world ? Coach.prompt(world, journey.data.has, name('hum')) : null; }
  function keepsakes() { return world.def.id === 'nest' ? Mem.places(journey.data.satchel, world.nest) : []; }

  // lessons stay up until done, and end on leaving the nest
  function teach(called) {
    var has = journey.data.has;
    if (!(has.lesson < 3)) return;
    if (world.def.id !== 'nest') { has.lesson = 3; return; }
    var p = world.player, moved = Math.hypot(p.x - world.nest.x, p.y - world.nest.y) > 12;
    has.lesson = Coach.nextLesson(has.lesson, { moved: moved, called: called });
    if (has.lesson < 3) hint(Coach.lesson(has.lesson, settings, usingPad), 0.5);
    else journey.save();
  }

  function tick(pad) {
    if (screen === 'movie') movieTick();
    if (screen === 'title') titleTick();
    if (screen === 'credits-screen') roll(G.DT);
    if (screen !== 'play') return;
    var keys = Object.assign({}, held, tapped);   // a tap shorter than one tick still counts
    tapped = {};
    var s = window.Input.read(settings, keys, pad);
    if (needRelease) { if (s.call) s.call = false; else needRelease = false; }
    if (s.call) charge = charge === null ? 0 : Math.min(1, charge + G.DT / 0.85);
    else if (charge !== null) { pendingCall = charge; charge = null; }
    var send = s.send || !!keys.mouse;
    if (s.mx || s.my) heading = { x: s.mx, y: s.my };
    // the right stick's aim holds after release, until you walk or use the mouse
    var pointed = aimStick(s.aimX, s.aimY, G.DT);
    if (pointed) padAim = pointed;
    else if (s.mx || s.my || mouse) padAim = null;
    teach(pendingCall);
    world.update({ mx: s.mx, my: s.my, sneak: s.sneak, call: pendingCall, throwAt: send && !sendHeld ? target(s) : null, hum: s.hum && !humHeld });
    sendHeld = send; humHeld = s.hum;
    var t = world.pebbleCount > 0 && world.state === 'play' ? target(s) : null;
    aim = t && world.aimPoint(t.x, t.y);
    pendingCall = null;
    handleEvents();
    journey.note(world);
    // the nest lights up three times, then the card
    if (endClock) {
      var before = endClock;
      endClock += G.DT;
      [0.2, 1.1, 2.0].forEach(function (at) {
        if (before < at && endClock >= at && world.nest) { world.fields[window.Game.CH.GOLD].emit(world.nest.x, world.nest.y, 1.1); A.sfx('chime', at * 3 | 0, world.nest.x); }
      });
      if (endClock > 3.4) { endClock = 0; journey.data.has.creditsDue = true; journey.save(); show('ending'); return; }
    }
    if (++ticks % 10 === 0) journey.hear(world);
    if (world.state === 'left') { open(journey.travel(world)); return; }
    $('hud-count').textContent = Coach.singing(world);
    var near = Mem.near(keepsakes(), world.player);
    if (near && near.item !== nearItem) hint(near.line, 4);
    nearItem = near && near.item;
    renderer.absorb(world.fields, null, [world.hum, world.mist]);
    perk = Math.max(0, perk - G.DT * 2.2);
    fade = Math.min(1, fade + G.DT * 3);
    if (hintTimer > 0) { hintTimer -= G.DT; if (hintTimer <= 0) $('hud-hint').style.opacity = 0; }
    if (caughtTimer > 0) { caughtTimer -= G.DT; if (caughtTimer <= 0) open(journey.enter()); }
    A.ambient(G.DT);
  }

  function render() {
    var g = renderer.fx;
    if (screen === 'movie') {
      if (movie.playing) Intro.draw(movieG, movie.t); else Intro.waiting(movieG, movie.t);
      return;
    }
    if (screen === 'map') {
      var rooms = window.Chart.view(journey.data, window.Rooms.all);
      window.MapView.draw(g, rooms, { close: mapClose, carrying: !!journey.data.carrying, clock: performance.now() / 1000 });
      window.MapView.you(g, rooms, world.player, mapClose);
      return;
    }
    if (screen === 'title' && demo) {
      var d = demo.world;
      renderer.drawField(d.grid, d.fields, { player: d.player, time: d.time, fade: fade, gain: settings.calm ? 0.6 : 1 });
      renderer.drawWorld(d, { perk: 0, charge: null, prompt: null, aim: null });
      return;
    }
    if (!world) { g.clearRect(0, 0, 1280, 800); return; }
    renderer.drawField(world.grid, world.fields, { player: world.player, nest: world.nest, time: world.time, fade: fade, gain: settings.calm ? 0.6 : 1, extra: [world.hum, world.mist] });
    renderer.drawWorld(world, { perk: Math.max(perk, charge !== null ? charge * 0.7 : 0), charge: charge, prompt: prompt(), aim: aim, keepsakes: keepsakes() });
  }

  // scale the stage to the window, and draw at the screen's real resolution
  function fit() {
    var s = Math.min(innerWidth / 1280, innerHeight / 800);
    $('stage').style.transform = 'scale(' + s + ') translate(-50%,-50%)';
    var k = Math.max(1, Math.min(2, s * (window.devicePixelRatio || 1)));
    ['gl', 'fx', 'movie-art'].forEach(function (id) {
      var c = $(id), w = Math.round(1280 * k);
      if (c.width !== w) { c.width = w; c.height = Math.round(800 * k); }
    });
    renderer.fx.setTransform(k, 0, 0, k, 0, 0);
    movieG.setTransform(k, 0, 0, k, 0, 0);
  }
  window.addEventListener('resize', function () { fit(); render(); });

  var last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);   // first, so that one exception cannot stop the loop
    acc += Math.min(0.1, (now - last) / 1000); last = now;
    var pad = pollPad(), n = 0;
    $('sound-note').classList.toggle('hidden', A.running());
    while (acc >= G.DT && n < 4) { tick(pad); acc -= G.DT; n++; }
    if (n === 4) acc = 0;
    if (n) render();
  }

  window.__hush = {
    get world() { return world; }, get screen() { return screen; }, get journey() { return journey; },
    get settings() { return settings; }, get charge() { return charge; }, get demo() { return demo; }, get movieTime() { return movie.t; }, get prompt() { return prompt(); },
    skipIntro: function () { if (screen === 'movie') show('title'); }
  };
  fit();
  // the drawn lettering has to be loaded before the canvas first asks for it
  if (document.fonts) ['Nightlight', 'Nightlight Frost'].forEach(function (f) { document.fonts.load("40px '" + f + "'"); });
  apply();
  drawSettings();
  show('movie');
  requestAnimationFrame(frame);
})();
