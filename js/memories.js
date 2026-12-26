/* What the nest says about each recovered thing, and where it sits. No DOM. */
(function (root) {
  'use strict';
  var lines = {
    button: 'A button. It was on your winter coat.',
    thimble: 'A thimble. Grandmother mended with it.',
    marble: 'A green glass marble. Still warm.',
    key: 'A tiny brass key. To what, you forget.',
    feather: 'A blue feather. Your first flight that never was.',
    ribbon: 'A red ribbon. It smells of home.',
    bell: 'A silver bell. It only rings for you.'
  };
  function places(satchel, nest) {
    return satchel.map(function (item, i) {
      // fill the arc far-apart first, so early finds never overlap
      var a = Math.PI * (0.2 + 0.6 * [0, 4, 2, 6, 1, 5, 3][i % 7] / 6);
      return { item: item, x: nest.x - Math.cos(a) * 45, y: nest.y + Math.sin(a) * 28, line: lines[item] || '' };
    });
  }
  function near(list, p) {
    for (var i = 0; i < list.length; i++) if (Math.hypot(list[i].x - p.x, list[i].y - p.y) < 8) return list[i];
    return null;
  }
  var api = { lines: lines, places: places, near: near };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Memories = api;
})(this);
