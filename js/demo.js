/* A scripted creature that plays one room behind the title screen. No DOM. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var Rooms = node ? require('./rooms.js') : root.Rooms;
  var Game = node ? require('./world.js') : root.Game;

  // tiles to visit in turn; creep once the sleeper is close
  var LEGS = [
    { to: [3, 9] }, { to: [6, 10] }, { to: [11, 9] }, { to: [11, 13] },
    { to: [15, 15], sneak: true }, { to: [19, 16], sneak: true }, { to: [21, 17], sneak: true }
  ];

  function steer(world, tx, ty) {
    var p = world.player, gx = tx * 10 + 5, gy = ty * 10 + 5;
    var path = world.findPath(p.x, p.y, gx, gy, false), t = path[0] || { x: gx, y: gy };
    if (path.length > 1) {
      // line up with the corridor before turning into it
      var cx = Math.floor(p.x / 10) * 10 + 5, cy = Math.floor(p.y / 10) * 10 + 5, along = Math.abs(t.x - cx) > 1;
      if (along ? Math.abs(p.y - cy) > 2 : Math.abs(p.x - cx) > 2) t = { x: cx, y: cy };
    }
    var dx = t.x - p.x, dy = t.y - p.y;
    return { mx: Math.abs(dx) > 1.2 ? Math.sign(dx) : 0, my: Math.abs(dy) > 1.2 ? Math.sign(dy) : 0 };
  }

  function create() {
    var world = new Game.World(Rooms.all['round-corner'], { entry: { x: 8, y: 70 } });
    var leg = 0, wait = 0.5, linger = 4;
    var demo = {
      world: world,
      done: false,
      tick: function () {
        var p = world.player, input = {}, l = LEGS[leg];
        if (l) {
          if (Math.hypot(l.to[0] * 10 + 5 - p.x, l.to[1] * 10 + 5 - p.y) < 3) leg++;
          else { input = steer(world, l.to[0], l.to[1]); input.sneak = !!l.sneak; }
        } else linger -= Game.DT;
        // only call where no sleeper can hear it
        wait -= Game.DT;
        var safe = world.hunters.every(function (h) { return Math.hypot(h.x - p.x, h.y - p.y) > 110; });
        if (wait <= 0 && safe) { input.call = 0.45; wait = 2.2; }
        world.update(input);
        demo.done = linger <= 0 || world.state !== 'play';
      }
    };
    return demo;
  }

  var api = { create: create };
  if (node) module.exports = api;
  else root.Demo = api;
})(this);
