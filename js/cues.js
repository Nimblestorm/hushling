/* On-screen words for sounds that matter. No DOM. */
(function (root) {
  'use strict';
  var WORDS = { wake: 'something wakes', stir: 'something mutters', twinkle: 'something small chimes' };
  function caption(e, p) {
    if (!WORDS.hasOwnProperty(e.type)) return null;
    var dx = e.x - p.x, dy = e.y - p.y;
    return WORDS[e.type] + ' ' + (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '→' : '←') : (dy > 0 ? '↓' : '↑'));
  }
  var api = { caption: caption };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cues = api;
})(this);
