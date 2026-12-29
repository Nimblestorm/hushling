/* Draws the map from Chart.view(). One tile is 10 px; everything known is fitted above the legend. */
(function (root) {
  'use strict';
  var AREA = { x: 40, y: 20, w: 1200, h: 660 };

  // the scale and offset that centre every room and mark in AREA, never enlarging
  function fit(rooms, close) {
    var here = close && rooms.filter(function (r) { return r.current; })[0];
    if (here) return { scale: 1.6, x: AREA.x + AREA.w / 2 - 1.6 * (here.pos[0] * 320 + 160), y: AREA.y + AREA.h / 2 - 1.6 * (here.pos[1] * 200 + 100) };
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    function box(l, t, r, b) { x0 = Math.min(x0, l); y0 = Math.min(y0, t); x1 = Math.max(x1, r); y1 = Math.max(y1, b); }
    rooms.forEach(function (r) {
      var ox = r.pos[0] * 320, oy = r.pos[1] * 200;
      box(ox, oy, ox + 320, oy + 200);
      // a mark's glyph is wider than its tile
      r.marks.forEach(function (m) {
        var x = ox + m.x * 10 + 5, y = oy + m.y * 10 + 5;
        box(x - 15, y - 17, x + 15, y + 17);
      });
    });
    if (!rooms.length) return { scale: 1, x: 0, y: 0 };
    var s = Math.min(1, AREA.w / (x1 - x0), AREA.h / (y1 - y0));
    return { scale: s, x: AREA.x + AREA.w / 2 - s * (x0 + x1) / 2, y: AREA.y + AREA.h / 2 - s * (y0 + y1) / 2 };
  }
  // on top of whatever transform the canvas already has; the caller restores
  function place(g, rooms, close) {
    var f = fit(rooms, close);
    g.save();
    if (close) { g.beginPath(); g.rect(AREA.x, AREA.y, AREA.w, AREA.h); g.clip(); }
    g.translate(f.x, f.y); g.scale(f.scale, f.scale);
    return f.scale;
  }

  // things that stop you are not floor: falling water, thin wall and crystal have their own colours
  var SOLID = { '#': '#5f86b8', W: '#3fc6d8', T: '#8d78b0', c: '#e8d9a0' };
  function colour(tile, current) {
    return Object.prototype.hasOwnProperty.call(SOLID, tile) ? SOLID[tile] : current ? '#1d3358' : '#121f38';
  }

  function draw(g, rooms, opts) {
    opts = opts || {};
    g.clearRect(0, 0, 1280, 800);
    if (!rooms.length) {
      g.fillStyle = '#cfe2ff'; g.font = 'italic 22px Georgia'; g.textAlign = 'center';
      g.fillText('nothing heard yet', 640, 400);
      return;
    }
    var scale = place(g, rooms, opts.close);
    rooms.forEach(function (r) {
      var ox = r.pos[0] * 320, oy = r.pos[1] * 200;
      var tile = scale < 1 ? 10.5 : 10;   // shrunk tiles overlap a little, or seams show between them
      for (var y = 0; y < 20; y++) for (var x = 0; x < 32; x++) {
        if (r.bits[y * 32 + x] !== '1') continue;
        g.fillStyle = colour(r.map[y][x], r.current);
        g.fillRect(ox + x * 10, oy + y * 10, tile, tile);
      }
      r.marks.forEach(function (m) {
        var x = ox + m.x * 10 + 5, y = oy + m.y * 10 + 5;
        g.fillStyle = m.type === 'item' || m.type === 'home' ? '#ffd27a' : m.type === 'door' ? '#ff8a7c' : '#9dffc0';
        g.font = 'bold 28px Georgia'; g.textAlign = 'center';
        g.fillText(m.type === 'home' ? '⌂' : m.type === 'item' ? '✦' : m.type === 'door' ? '▮' : '?', x, y + 9);
        // with something precious in hand, home calls
        if (m.type === 'home' && opts.carrying) {
          g.strokeStyle = '#ffd27a'; g.lineWidth = 2 / scale;
          g.beginPath(); g.arc(x, y, (16 + 4 * Math.sin(opts.clock * 4)) / Math.min(1, scale), 0, 7); g.stroke();
        }
      });
      // outlined even when nothing in it was heard, so a room walked through in silence still shows
      g.strokeStyle = r.current ? 'rgba(200,225,255,.5)' : 'rgba(200,225,255,.2)';
      g.lineWidth = 1 / scale;
      g.strokeRect(ox, oy, 320, 200);
    });
    g.restore();
  }
  // the player's place inside the current room
  function you(g, rooms, player, close) {
    var here = rooms.filter(function (r) { return r.current; })[0];
    if (!here) return;
    var scale = place(g, rooms, close);
    g.fillStyle = '#fff'; g.beginPath();
    g.arc(here.pos[0] * 320 + player.x, here.pos[1] * 200 + player.y, Math.max(5, 7 / scale), 0, 7);   // stays visible when shrunk
    g.fill();
    g.restore();
  }
  var api = { AREA: AREA, colour: colour, fit: fit, draw: draw, you: you };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MapView = api;
})(this);
