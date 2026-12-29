/* What has been heard of each room, and what the map should show. No DOM. */
(function (root) {
  'use strict';
  var EMPTY = new Array(641).join('0');

  function heard(world, x, y) {
    var pts = [[0, 0], [-7, 0], [7, 0], [0, -7], [0, 7]];
    for (var f = 0; f < 3; f++) for (var i = 0; i < pts.length; i++) {
      if (world.fields[f].hear(x + pts[i][0], y + pts[i][1]) > 0.02) return true;
    }
    for (var j = 0; world.hum && j < pts.length; j++) if (world.hum.hear(x + pts[j][0], y + pts[j][1]) > 0.02) return true;
    return false;
  }

  // returns the room's 640 tiles as '0'/'1', adding whatever sound is touching now
  function record(bits, world) {
    var out = (bits || EMPTY).split('');
    for (var ty = 0; ty < 20; ty++) for (var tx = 0; tx < 32; tx++) {
      var i = ty * 32 + tx;
      if (out[i] !== '1' && heard(world, tx * 10 + 5, ty * 10 + 5)) out[i] = '1';
    }
    return out.join('');
  }

  function view(data, rooms) {
    var visited = data.visited || {};
    // walked through or heard; the room you are in always counts, so the player dot has somewhere to be
    function explored(id) { return id === data.room || !!visited[id] || (!!data.heard[id] && data.heard[id].indexOf('1') >= 0); }
    return Object.keys(rooms).filter(explored).map(function (id) {
      var def = rooms[id], bits = data.heard[id] || EMPTY, marks = [], ways = {};
      def.map.forEach(function (row, y) {
        // home is marked whether or not it has been heard
        if (id === 'nest' && row.indexOf('N') >= 0) marks.push({ type: 'home', x: row.indexOf('N'), y: y });
        for (var x = 0; x < 32; x++) {
          if (bits[y * 32 + x] !== '1') continue;
          var c = row[x];
          if (c === 'K' && !data.taken[id]) marks.push({ type: 'item', x: x, y: y });
          if (c === 'D' && !data.doors[id]) marks.push({ type: 'door', x: x, y: y });
          if (c === '#') continue;
          var side = x === 0 ? 'west' : x === 31 ? 'east' : y === 0 ? 'north' : y === 19 ? 'south' : null;
          if (side && !ways[side] && !explored(def.exits[side])) { ways[side] = true; marks.push({ type: 'way', x: x, y: y }); }
        }
      });
      return { id: id, pos: def.pos, map: def.map, bits: bits, marks: marks, current: id === data.room };
    });
  }

  var api = { record: record, view: view };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Chart = api;
})(this);
