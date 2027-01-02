/* Turns held keys and a gamepad snapshot into what the player is doing. No DOM. */
(function (root) {
  'use strict';
  var DEAD = 0.25;
  function read(settings, held, pad) {
    function key(a) { return settings.keys[a].some(function (c) { return held[c]; }); }
    function button(i) { return !!(pad && pad.buttons[i]); }
    function axis(i) { var v = pad ? pad.axes[i] || 0 : 0; return Math.abs(v) < DEAD ? 0 : v; }
    function clamp(v) { return Math.max(-1, Math.min(1, v)); }
    return {
      mx: clamp((key('right') || button(15) ? 1 : 0) - (key('left') || button(14) ? 1 : 0) + axis(0)),
      my: clamp((key('down') || button(13) ? 1 : 0) - (key('up') || button(12) ? 1 : 0) + axis(1)),
      sneak: key('creep') || button(settings.pad.creep),
      call: key('call') || button(settings.pad.call),
      send: key('send') || button(settings.pad.send),
      hum: key('hum') || button(settings.pad.hum),
      aimX: axis(2), aimY: axis(3)
    };
  }
  // whether the pad is being used at all: a stick past the dead zone or any button down
  function active(pad) {
    return !!pad && (pad.axes.slice(0, 4).some(function (v) { return Math.abs(v) >= DEAD; }) || pad.buttons.some(Boolean));
  }
  // the direction the right stick points and how far along the throw to aim, or nothing while it rests
  var REST = 0.35, FULL = 0.95, NEAREST = 0.2, SPRING = 0.15;
  function aim(x, y) {
    var d = Math.hypot(x, y);
    if (d < REST) return null;
    var k = Math.min(1, (d - REST) / (FULL - REST));
    return { x: x / d, y: y / d, reach: NEAREST + (1 - NEAREST) * k };
  }
  // A released stick springs back through every shorter distance. Remember the last
  // moment, so that on release the aim is where it was before the stick let go.
  function aimer() {
    var recent = [], time = 0;
    return function (x, y, dt) {
      time += dt;
      var now = aim(x, y);
      if (now) {
        recent.push({ aim: now, t: time });
        while (time - recent[0].t > SPRING) recent.shift();
        return now;
      }
      var best = null;
      recent.forEach(function (r) { if (!best || r.aim.reach >= best.reach) best = r.aim; });
      recent = [];
      return best;
    };
  }
  var SHAKES = { stir: { duration: 120, strong: 0.15, weak: 0.4 }, wake: { duration: 250, strong: 0.5, weak: 0.6 }, caught: { duration: 500, strong: 1, weak: 1 } };
  function rumble(event) { return SHAKES[event] || null; }
  var api = { read: read, active: active, aim: aim, aimer: aimer, rumble: rumble };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Input = api;
})(this);
