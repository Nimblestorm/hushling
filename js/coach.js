/* What to tell the player, and when. No DOM. */
(function (root) {
  'use strict';
  var PAD = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 10: 'LS', 11: 'RS' };

  function keyName(c) { return c.replace(/^Key|^Digit/, '').replace(/^Arrow(\w+)$/, '$1 arrow').replace(/(Shift|Control|Alt)(Left|Right)/, '$2 $1'); }
  // the name of whatever does this on the device in the player's hands
  function label(action, settings, pad) {
    if (pad) return PAD[settings.pad[action]] || 'button ' + settings.pad[action];
    return keyName(settings.keys[action][0]);
  }

  function mapNudge(data) {
    return !data.has.mapped && !data.has.nudged && Object.keys(data.visited).length >= 4;
  }

  // above the creature: until the first hum, and again beside the Old Door while it is shut
  function prompt(world, has, hum) {
    if (!has.hum) return null;
    var wall = world.def.id === 'old-door' && !world.doorOpen && Math.abs(world.player.x - 205) < 50;
    return !has.hummed || wall ? hum + ': hum' : null;
  }
  function nearThin(world) {
    var p = world.player;
    return world.tiles.some(function (row, y) {
      return row.some(function (t, x) { return t === 'T' && Math.hypot(x * 10 + 5 - p.x, y * 10 + 5 - p.y) < 30; });
    });
  }
  // records the hum and returns what it is worth saying, if anything
  function hummed(world, has) {
    var first = !has.hummed;
    has.hummed = true;
    if (!has.thinTold && nearThin(world)) { has.thinTold = true; return 'the thin wall lets your hum through. it will not break'; }
    return first && world.def.id === 'hum-hollow' ? 'nothing more here. the way on is back up' : null;
  }

  // how many of a room's singing stones are still ringing
  function singing(world) {
    if (world.doorOpen || !world.doorTiles.length || !world.crystals.length) return '';
    var n = world.crystals.filter(function (c) { return world.time - c.rung < 7; }).length;
    return n ? n + ' of ' + world.crystals.length + ' singing' : '';
  }

  // the first room teaches one thing at a time: walk, whisper, shout
  function nextLesson(step, did) {
    if (step === 0 && did.moved) return 1;
    if (step === 1 && did.called !== null && did.called !== undefined) return 2;
    if (step === 2 && did.called > 0.6) return 3;
    return step;
  }
  function lesson(step, settings, pad) {
    if (step === 0) {
      var move = pad ? 'the left stick' : ['up', 'left', 'down', 'right'].map(function (a) { return label(a, settings, false); }).join(' ');
      return 'you see by the sound you make. move with ' + move;
    }
    return step === 1 ? 'tap ' + label('call', settings, pad) + ' to whisper' : 'hold ' + label('call', settings, pad) + ' to shout';
  }

  var api = { nextLesson: nextLesson, lesson: lesson, singing: singing, keyName: keyName, label: label, mapNudge: mapNudge, prompt: prompt, hummed: hummed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Coach = api;
})(this);
