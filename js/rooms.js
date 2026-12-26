/* Room registry and border geometry. */
(function (root) {
  'use strict';
  var all = {};
  var api = {
    all: all,
    add: function (def) { all[def.id] = def; },
    openings: function (def) {
      var out = { north: [], south: [], west: [], east: [] }, i;
      for (i = 0; i < 32; i++) {
        if (def.map[0][i] !== '#') out.north.push(i);
        if (def.map[19][i] !== '#') out.south.push(i);
      }
      for (i = 0; i < 20; i++) {
        if (def.map[i][0] !== '#') out.west.push(i);
        if (def.map[i][31] !== '#') out.east.push(i);
      }
      return out;
    },
    // where you appear after leaving a room by `side` at (x, y)
    arrive: function (side, x, y) {
      if (side === 'east') return { x: 8, y: y };
      if (side === 'west') return { x: 312, y: y };
      if (side === 'north') return { x: x, y: 192 };
      return { x: x, y: 8 };
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rooms = api;
})(this);
