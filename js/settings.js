/* Player settings: validation, saving and rebinding. No DOM. */
(function (root) {
  'use strict';
  var KEY = 'hushling-full-settings';
  var RESERVED = ['KeyM', 'Escape'];

  function defaults() {
    return {
      v: 1, volume: 70, levels: { hum: 100, voice: 100, world: 100, music: 100 }, muted: false, rumble: true, calm: false, contrast: false, captions: false,
      assists: { slow: false, dull: false, glow: false },
      keys: {
        up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
        creep: ['ShiftLeft', 'ShiftRight', 'KeyC'], call: ['Space'], map: ['Tab', 'KeyQ'], pause: ['KeyP'], send: ['KeyE'], hum: ['KeyF']
      },
      padLayout: 2,
      pad: { call: 0, map: 3, creep: 1, pause: 9, send: 5, hum: 2 }
    };
  }

  var FIRST_PAD = { call: 0, map: 3, creep: 5, pause: 9, send: 2, hum: 4 };

  function load(storage, noCtrl) {
    var s = defaults(), d;
    try { d = JSON.parse(storage.getItem(KEY)); } catch (e) { return s; }
    if (!d || d.v !== 1) return s;
    if (Number.isFinite(d.volume)) s.volume = Math.max(0, Math.min(100, d.volume));
    Object.keys(s.levels).forEach(function (k) {
      if (d.levels && Number.isFinite(d.levels[k])) s.levels[k] = Math.max(0, Math.min(100, d.levels[k]));
    });
    ['muted', 'rumble', 'calm', 'contrast', 'captions'].forEach(function (k) { if (typeof d[k] === 'boolean') s[k] = d[k]; });
    Object.keys(s.assists).forEach(function (k) { if (d.assists && typeof d.assists[k] === 'boolean') s.assists[k] = d.assists[k]; });
    Object.keys(s.keys).forEach(function (k) {
      var v = d.keys && d.keys[k];
      if (Array.isArray(v) && v.length && v.every(function (c) { return typeof c === 'string'; })) s.keys[k] = v.slice(0, 3);
    });
    // a save still holding the first default layout gets the current one
    if (d.pad && d.padLayout !== 2 && Object.keys(d.pad).every(function (k) { return d.pad[k] === FIRST_PAD[k]; })) d.pad = null;
    Object.keys(s.pad).forEach(function (k) { if (d.pad && Number.isInteger(d.pad[k]) && d.pad[k] >= 0 && d.pad[k] < 32) s.pad[k] = d.pad[k]; });
    addNewActions(s, d);
    creepOnC(s);
    // a browser keeps Ctrl+W for itself, so a page cannot safely use Ctrl
    if (noCtrl) Object.keys(s.keys).forEach(function (a) {
      if (s.keys[a].some(function (c) { return c.indexOf('Control') === 0; })) s.keys[a] = defaults().keys[a];
    });
    if (!keysValid(s.keys)) s.keys = defaults().keys;
    if (!padValid(s.pad)) s.pad = defaults().pad;
    return s;
  }

  // C creeps as well as Shift, unless the player gave C to something else
  function creepOnC(s) {
    var taken = Object.keys(s.keys).some(function (a) { return a !== 'creep' && s.keys[a].indexOf('KeyC') >= 0; });
    if (taken) s.keys.creep = s.keys.creep.filter(function (c) { return c !== 'KeyC'; });
    else if (s.keys.creep.join() === 'ShiftLeft,ShiftRight') s.keys.creep.push('KeyC');
  }

  // Actions added after a player saved their controls must not collide with
  // what they chose: move the new one to a free key or button instead.
  var NEW_ACTIONS = ['send', 'hum'];
  var SPARE_KEYS = ['KeyE', 'KeyF', 'KeyR', 'KeyC', 'KeyX', 'KeyZ'], SPARE_PAD = [2, 4, 6, 7, 8];
  function addNewActions(s, d) {
    if (d.keys) NEW_ACTIONS.forEach(function (a) {
      if (d.keys[a]) return;
      var used = [];
      Object.keys(s.keys).forEach(function (b) { if (b !== a) used = used.concat(s.keys[b]); });
      var free = s.keys[a].concat(SPARE_KEYS).filter(function (c) { return used.indexOf(c) < 0; });
      if (free.length) s.keys[a] = [free[0]];
    });
    if (d.pad) NEW_ACTIONS.forEach(function (a) {
      if (d.pad[a] !== undefined) return;
      var used = Object.keys(s.pad).filter(function (b) { return b !== a; }).map(function (b) { return s.pad[b]; });
      var free = [s.pad[a]].concat(SPARE_PAD).filter(function (i) { return used.indexOf(i) < 0; });
      if (free.length) s.pad[a] = free[0];
    });
  }

  // Whole-map checks, run after merging stored values: every code a non-empty
  // string, none reserved, and each code used by at most one action.
  function keysValid(keys) {
    var seen = {};
    return Object.keys(keys).every(function (a) {
      return keys[a].every(function (c) {
        if (typeof c !== 'string' || c === '' || RESERVED.indexOf(c) >= 0 || seen[c]) return false;
        seen[c] = true;
        return true;
      });
    });
  }

  // Pad values must be unique and must not be the d-pad buttons 12 to 15.
  function padValid(pad) {
    var seen = {};
    return Object.keys(pad).every(function (a) {
      var v = pad[a];
      if (v >= 12 && v <= 15) return false;
      if (seen[v]) return false;
      seen[v] = true;
      return true;
    });
  }

  function save(storage, s) {
    try { storage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* settings just do not persist */ }
  }

  function bindKey(s, action, code, noCtrl) {
    if (RESERVED.indexOf(code) >= 0 || (noCtrl && code.indexOf('Control') === 0)) return false;
    var old = s.keys[action];
    Object.keys(s.keys).forEach(function (a) {
      if (a === action) return;
      var rest = s.keys[a].filter(function (c) { return c !== code; });
      // an action that would be left with nothing takes the keys being given up
      s.keys[a] = rest.length ? rest : old.filter(function (c) { return c !== code; });
    });
    s.keys[action] = [code];
    return true;
  }

  function bindButton(s, action, index) {
    if (index >= 12 && index <= 15) return false; // d-pad is fixed movement
    var old = s.pad[action];
    Object.keys(s.pad).forEach(function (a) { if (a !== action && s.pad[a] === index) s.pad[a] = old; });
    s.pad[action] = index;
    return true;
  }

  // keys and pad buttons only; the other settings stay as they are
  function resetControls(s) {
    var d = defaults();
    s.keys = d.keys; s.pad = d.pad;
  }

  var api = { defaults: defaults, load: load, save: save, bindKey: bindKey, bindButton: bindButton, resetControls: resetControls };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Settings = api;
})(this);
