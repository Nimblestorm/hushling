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
  // the direction the right stick points, or nothing while it rests
  function aim(x, y) { var d = Math.hypot(x, y); return d < 0.35 ? null : { x: x / d, y: y / d }; }
  var api = { read: read, active: active, aim: aim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Input = api;
})(this);
