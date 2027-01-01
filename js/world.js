/* HUSHLING — game rules. No DOM, no audio: runs identically in node (tests) and
   in the browser. Positions are in grid cells; one tile is 10x10 cells. */
(function (root) {
  'use strict';
  var Sim = (typeof module !== 'undefined' && module.exports) ? require('./sim.js') : root.Sim;

  var T = 10, TW = 32, TH = 20;
  var STEPS = 3;                 // wave steps per game tick (1/60 s)
  var DT = 1 / 60;
  var R = 3.0;                   // player radius
  var SPEED = 38, SNEAK = 19;
  var CH = { SELF: 0, GOLD: 1, PEBBLE: 2, RED: 3 };

  var KINDS = {
    //           thr    wake  speed search  emit-step
    s: { thr: 0.085, wake: 0.75, speed: 29, search: 2.6 },
    p: { thr: 0.065, wake: 0.50, speed: 31, search: 2.0 },
    L: { thr: 0.048, wake: 0.60, speed: 33, search: 3.2 }
  };

  var THROW = 110;               // how far a pebble can be thrown
  var POUCH = 3;                 // pebbles carried into each room
  var ROAR = 60;                 // how far a waterfall covers noise, in cells

  function World(def, opts) {
    opts = opts || {};
    this.def = def;
    this.assists = opts.assists || {};
    this.time = 0;
    this.tick = 0;
    this.state = 'play';         // 'play' | 'left' | 'caught'
    this.events = [];
    this.grid = new Sim.Grid();
    this.fields = [0, 1, 2, 3].map(function () { return new Sim.Field(this.grid); }, this);
    // the low hum travels in its own copy of the room, where thin walls let it through
    this.humGrid = new Sim.Grid();
    this.hum = new Sim.Field(this.humGrid);
    this.humCooldown = 0;
    this.mist = new Sim.Field(this.grid);   // the shimmer of falling water: seen, never heard
    this.tiles = [];
    this.hunters = [];
    this.crystals = [];
    this.pebbles = [];           // flying or ringing
    this.has = opts.has || {};
    this.pebbleCount = this.has.pebble ? POUCH : 0;
    this.gift = null;            // something that teaches you a new sound
    this.gained = null;
    this.nest = null;
    this.item = null;
    this.itemTaken = !!opts.taken;
    this.exit = null;
    this.friend = null;
    this.carried = opts.carried || null;   // something precious, on its way home
    this.delivered = null;
    this.carrying = !!this.carried;
    this.doorOpen = !!opts.doorOpen;
    this.doorTiles = [];
    this.falls = [];             // waterfalls: their roar covers your noise
    this.callCooldown = 0;
    this.pebbleCooldown = 0;
    this.lastCall = { x: 0, y: 0, t: -99, power: 0 };
    this.calls = 0;
    this.seed = 13;

    var patrol = 0;
    for (var ty = 0; ty < TH; ty++) {
      this.tiles.push(def.map[ty].split(''));
      // the way home is not the way you came: rooms change while you carry
      if (this.carried && def.whenCarrying) def.whenCarrying.forEach(function (c) { if (c[1] === ty) this.tiles[ty][c[0]] = c[2]; }, this);
      for (var tx = 0; tx < TW; tx++) {
        var c = this.tiles[ty][tx];
        var cx = tx * T + T / 2, cy = ty * T + T / 2;
        if (c === 'N') { this.nest = { x: cx, y: cy }; }
        if (c === 'K' && !this.itemTaken) { this.item = { x: cx, y: cy, cool: 0 }; }
        if (c === 'G' && def.gift && !this.has[def.gift]) { this.gift = { x: cx, y: cy }; }
        if (c === 'F') { this.friend = { x: cx, y: cy, following: false, reply: 0, cool: 0, trail: [], face: -1 }; }
        if (c === 'c') { this.crystals.push({ x: cx, y: cy, tx: tx, ty: ty, cool: 0, pending: 0, rung: -99, glow: 0 }); }
        if (c === 'D') { this.doorTiles.push([tx, ty]); }
        if (c === 'W') { this.falls.push({ x: cx, y: cy }); }
        if (c === 's' || c === 'p' || c === 'L') {
          var h = {
            kind: c, x: cx, y: cy, home: { x: cx, y: cy }, state: c === 's' ? 'sleep' : 'patrol',
            timer: 0, stir: 0, target: null, path: [], face: 1, moving: 0, step: 0, echo: null, heardAt: -99, wp: 0, route: null
          };
          if (c !== 's') {
            var route = def.patrols[patrol++];
            h.route = route.map(function (q) { return { x: q[0] * T + T / 2, y: q[1] * T + T / 2 }; });
          }
          this.hunters.push(h);
        }
      }
    }
    var start = opts.entry || this.nest || { x: 160, y: 100 };
    this.player = { x: start.x, y: start.y, face: 1, moving: 0, step: 0, sneaking: false };
    this.buildMaterial();
  }

  World.prototype.rand = function () {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  };

  World.prototype.tileAt = function (x, y) {
    var tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (tx < 0 || ty < 0 || tx >= TW || ty >= TH) return '#';
    return this.tiles[ty][tx];
  };

  World.prototype.solid = function (c) {
    return c === '#' || c === 'T' || c === 'c' || c === 'W' || (c === 'D' && !this.doorOpen);
  };

  World.prototype.buildMaterial = function () {
    var m = this.grid.mat, tiles = this.tiles;
    // a creature or keepsake drawn inside a pool or moss bed sits in it
    var ground = function (tx, ty) {
      var c = tiles[ty][tx];
      if ('NKFspL'.indexOf(c) >= 0 && tiles[ty][tx - 1] === tiles[ty][tx + 1] && '~,'.indexOf(tiles[ty][tx - 1]) >= 0) return tiles[ty][tx - 1];
      return c;
    };
    for (var y = 0; y < Sim.H; y++) for (var x = 0; x < Sim.W; x++) {
      var c = ground((x / T) | 0, (y / T) | 0);
      var v = Sim.AIR;
      if (c === '#' || c === 'T' || (c === 'D' && !this.doorOpen)) v = Sim.WALL;
      else if (c === '~' || c === 'W') v = Sim.WATER;
      else if (c === ',') v = Sim.MOSS;
      // water and moss get ragged edges so they read as natural
      m[y * Sim.W + x] = v;
      this.humGrid.mat[y * Sim.W + x] = c === 'T' ? Sim.AIR : v;
    }
    this.grid.rebuild();
    this.humGrid.rebuild();
  };

  // Move a circle, sliding along solid tiles. blockWater for creatures that can't swim.
  World.prototype.moveCircle = function (o, dx, dy, r, blockWater) {
    var self = this;
    function free(x, y) {
      var pts = [[-r, -r], [r, -r], [-r, r], [r, r], [0, -r], [0, r], [-r, 0], [r, 0]];
      for (var i = 0; i < pts.length; i++) {
        var k = i < 4 ? 0.8 : 1;
        var c = self.tileAt(x + pts[i][0] * k, y + pts[i][1] * k);
        if (self.solid(c) || (blockWater && c === '~')) return false;
      }
      return true;
    }
    if (dx && free(o.x + dx, o.y)) o.x += dx;
    else if (dx) {
      // corner assist: nudge toward the centre of the corridor
      var cy = Math.floor(o.y / T) * T + T / 2;
      if (!dy && free(cy === o.y ? o.x : o.x + dx, cy)) o.y += Math.sign(cy - o.y) * Math.min(Math.abs(cy - o.y), Math.abs(dx));
    }
    if (dy && free(o.x, o.y + dy)) o.y += dy;
    else if (dy) {
      var cx = Math.floor(o.x / T) * T + T / 2;
      if (!dx && free(cx, cx === o.x ? o.y : o.y + dy)) o.x += Math.sign(cx - o.x) * Math.min(Math.abs(cx - o.x), Math.abs(dy));
    }
  };

  // Breadth-first path over tiles. Returns a list of tile centres.
  World.prototype.findPath = function (ax, ay, bx, by, blockWater, avoid) {
    var s = Math.floor(ax / T) + Math.floor(ay / T) * TW;
    var g = Math.floor(bx / T) + Math.floor(by / T) * TW;
    var prev = new Int32Array(TW * TH).fill(-1);
    var q = [s]; prev[s] = s;
    var self = this;
    function ok(i) {
      var c = self.tiles[(i / TW) | 0][i % TW];
      return !self.solid(c) && !(blockWater && c === '~') && !(avoid && avoid[i] && i !== g);
    }
    var best = s, bestD = 1e9;
    for (var h = 0; h < q.length; h++) {
      var i = q[h];
      var d = Math.abs(i % TW - g % TW) + Math.abs(((i / TW) | 0) - ((g / TW) | 0));
      if (d < bestD) { bestD = d; best = i; }
      if (i === g) break;
      var nb = [i - 1, i + 1, i - TW, i + TW];
      for (var n = 0; n < 4; n++) {
        var j = nb[n];
        if (j < 0 || j >= TW * TH || prev[j] !== -1 || !ok(j)) continue;
        if (n < 2 && ((j / TW) | 0) !== ((i / TW) | 0)) continue;   // no wrapping across border columns
        prev[j] = i; q.push(j);
      }
    }
    var end = prev[g] !== -1 ? g : best;
    var out = [];
    for (var k = end; k !== s; k = prev[k]) out.push({ x: (k % TW) * T + T / 2, y: ((k / TW) | 0) * T + T / 2 });
    out.reverse();
    out.reached = end === g;
    return out;
  };

  World.prototype.call = function (charge) {
    if (this.callCooldown > 0 || this.state !== 'play') return false;
    var c = Math.max(0, Math.min(1, charge));
    var amp = 0.24 + 1.55 * Math.pow(c, 1.6);
    var p = this.player;
    // standing in water muffles you
    if (this.tileAt(p.x, p.y) === '~') amp *= 0.75;
    this.fields[CH.SELF].emit(p.x, p.y, amp);
    this.lastCall = { x: p.x, y: p.y, t: this.time, power: c };
    this.callCooldown = 0.45;
    this.calls++;
    this.events.push({ type: 'call', power: c, x: p.x, y: p.y });
    return true;
  };

  World.prototype.lowHum = function () {
    if (!this.has.hum || this.humCooldown > 0 || this.state !== 'play') return false;
    var p = this.player;
    this.hum.emit(p.x, p.y, 1.5, 7);
    this.lastCall = { x: p.x, y: p.y, t: this.time, power: 1 };
    this.humCooldown = 2.5;
    this.events.push({ type: 'hum', x: p.x, y: p.y });
    return true;
  };

  // your own voice, however you made it
  World.prototype.voice = function (x, y) {
    return Math.max(this.fields[CH.SELF].hear(x, y), this.hum.hear(x, y));
  };

  // where a throw at (tx, ty) is headed, ignoring walls so that aiming never reveals them
  World.prototype.aimPoint = function (tx, ty) {
    var p = this.player, dx = tx - p.x, dy = ty - p.y, k = Math.min(1, THROW / (Math.hypot(dx, dy) || 1));
    return { x: p.x + dx * k, y: p.y + dy * k };
  };

  World.prototype.throwPebble = function (tx, ty) {
    if (this.pebbleCount <= 0 || this.pebbleCooldown > 0 || this.state !== 'play') return false;
    var p = this.player, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
    var max = Math.min(d, THROW), x = p.x, y = p.y;
    for (var s = 1; s <= max; s += 1) {
      var nx = p.x + dx / d * s, ny = p.y + dy / d * s;
      if (this.solid(this.tileAt(nx, ny))) break;
      x = nx; y = ny;
    }
    this.pebbleCount--;
    this.pebbleCooldown = 1.0;
    this.pebbles.push({ sx: p.x, sy: p.y, x: x, y: y, t: 0, fly: 0.25 + Math.hypot(x - p.x, y - p.y) / 200, rings: 0 });
    this.events.push({ type: 'throw', x: p.x, y: p.y });
    return true;
  };

  World.prototype.updatePebbles = function () {
    for (var i = this.pebbles.length - 1; i >= 0; i--) {
      var b = this.pebbles[i];
      b.t += DT;
      if (b.t < b.fly) continue;
      var due = b.fly + b.rings * 0.75;
      if (b.rings < 3 && b.t >= due) {
        this.fields[CH.PEBBLE].emit(b.x, b.y, 1.0 - b.rings * 0.12);
        this.events.push({ type: 'pebble', n: b.rings, x: b.x, y: b.y });
        b.rings++;
      }
      if (b.t > b.fly + 3) this.pebbles.splice(i, 1);
    }
  };

  World.prototype.updatePlayer = function (input) {
    var p = this.player;
    var mx = input.mx || 0, my = input.my || 0, len = Math.hypot(mx, my);
    p.sneaking = !!input.sneak;
    if (len > 0.01) {
      if (len > 1) { mx /= len; my /= len; }
      var wet = this.tileAt(p.x, p.y) === '~';
      var sp = (p.sneaking ? SNEAK : SPEED) * (wet ? 0.65 : 1);
      var ox = p.x, oy = p.y;
      this.moveCircle(p, mx * sp * DT, my * sp * DT, R, false);
      var moved = Math.hypot(p.x - ox, p.y - oy);
      p.moving = moved > 0.05 ? 1 : 0;
      if (mx) p.face = mx > 0 ? 1 : -1;
      p.step += moved;
      if (p.step > (wet ? 9 : 13)) {
        p.step = 0;
        var t = this.tileAt(p.x, p.y);
        if (!p.sneaking) {
          var a = t === '~' ? 0.16 : t === ',' ? 0.035 : 0.075;
          // what you carry rings when you hurry
          if (this.carried) { a *= 1.6; this.events.push({ type: 'bell', x: p.x }); }
          this.fields[CH.SELF].emit(p.x, p.y, a, 3.2);
          this.events.push({ type: 'step', ground: t });
        } else {
          this.fields[CH.SELF].emit(p.x, p.y, 0.022, 3.0);
        }
      }
    } else p.moving = 0;
  };

  // near falling water a creature has to hear over the roar
  World.prototype.mask = function (x, y) {
    return this.falls.some(function (f) { return Math.hypot(f.x - x, f.y - y) < ROAR; }) ? 3 : 1;
  };

  World.prototype.updateFalls = function () {
    if (!this.falls.length || this.tick % 40 !== 1) return;
    this.falls.forEach(function (f) { this.mist.emit(f.x, f.y, 0.05, 3.5); }, this);
    var p = this.player;
    var near = this.falls.reduce(function (a, b) { return Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b; });
    this.events.push({ type: 'roar', x: near.x, y: near.y });
  };

  World.prototype.hunterHears = function (h) {
    var thr = KINDS[h.kind].thr * (this.assists.dull ? 1.5 : 1) * this.mask(h.x, h.y);
    var self = this.voice(h.x, h.y);
    var peb = this.fields[CH.PEBBLE].hear(h.x, h.y);
    if (self < thr && peb < thr) {
      // almost heard: it mutters and shifts, a warning that you were nearly too loud
      if (Math.max(self, peb) > thr * 0.55 && (h.state === 'sleep' || h.state === 'patrol') && h.stir <= 0) {
        h.stir = 1.8;
        this.events.push({ type: 'stir', x: h.x, y: h.y });
      }
      return;
    }
    var tgt;
    if (peb >= self) {
      var b = this.pebbles[this.pebbles.length - 1];
      if (!b) return;
      tgt = { x: b.x, y: b.y };
    } else {
      tgt = (this.time - this.lastCall.t < 4) ? { x: this.lastCall.x, y: this.lastCall.y }
        : { x: this.player.x, y: this.player.y };
    }
    this.alert(h, tgt);
  };

  World.prototype.alert = function (h, tgt) {
    if (this.time - h.heardAt < 0.3) return;
    h.heardAt = this.time;
    h.target = tgt;
    if (h.state === 'sleep' || h.state === 'patrol' || h.state === 'return') {
      h.timer = KINDS[h.kind].wake * (h.state === 'return' ? 0.4 : 1);
      this.events.push({ type: 'wake', kind: h.kind, x: h.x, y: h.y });
      h.state = 'wake';
    } else if (h.state === 'hunt' || h.state === 'search') {
      h.state = 'hunt';
      h.path = this.findPath(h.x, h.y, tgt.x, tgt.y, true);
    }
  };

  World.prototype.follow = function (h, speed) {
    if (!h.path.length) return true;
    var w = h.path[0], dx = w.x - h.x, dy = w.y - h.y, d = Math.hypot(dx, dy), s = speed * DT * (this.assists.slow ? 0.7 : 1);
    if (d <= s) { h.x = w.x; h.y = w.y; h.path.shift(); }
    else { h.x += dx / d * s; h.y += dy / d * s; }
    if (Math.abs(dx) > 0.5) h.face = dx > 0 ? 1 : -1;
    h.moving = 1;
    h.step += s;
    if (h.step > 14) {
      h.step = 0;
      this.fields[CH.RED].emit(h.x, h.y, h.state === 'patrol' ? 0.13 : 0.2, 3.5);
      this.events.push({ type: 'thud', x: h.x, y: h.y, kind: h.kind });
    }
    return !h.path.length;
  };

  World.prototype.updateHunter = function (h) {
    var k = KINDS[h.kind], p = this.player;
    if (h.stir > 0) h.stir -= DT;
    this.hunterHears(h);
    h.moving = 0;
    var d = Math.hypot(p.x - h.x, p.y - h.y);

    // close-range senses
    if (h.state === 'sleep') {
      if (d < (p.sneaking || !p.moving ? 6.5 : 12)) this.alert(h, { x: p.x, y: p.y });
    } else if (h.state !== 'wake') {
      var near = p.sneaking || !p.moving ? 10 : 24;
      if (d < near && this.clearLine(h.x, h.y, p.x, p.y)) this.alert(h, { x: p.x, y: p.y });
    }

    switch (h.state) {
      case 'wake':
        h.timer -= DT;
        if (h.timer <= 0) { h.state = 'hunt'; h.path = this.findPath(h.x, h.y, h.target.x, h.target.y, true); }
        break;
      case 'hunt':
        if (this.follow(h, k.speed)) {
          // last little step to the exact spot
          var dx = h.target.x - h.x, dy = h.target.y - h.y, dd = Math.hypot(dx, dy);
          var ox = h.x, oy = h.y;
          var last = k.speed * DT * (this.assists.slow ? 0.7 : 1);
          if (dd > 1.5) this.moveCircle(h, dx / dd * last, dy / dd * last, 3, true);
          if (dd <= 1.5 || Math.hypot(h.x - ox, h.y - oy) < 0.05) { h.state = 'search'; h.timer = k.search; }
          else h.moving = 1;
        }
        break;
      case 'search':
        h.timer -= DT;
        if (((h.timer * 2) | 0) % 2) h.face = 1; else h.face = -1;
        if (h.timer <= 0) {
          h.state = 'return';
          var goal = h.route ? h.route[h.wp] : h.home;
          h.path = this.findPath(h.x, h.y, goal.x, goal.y, true);
        }
        break;
      case 'return':
        if (this.follow(h, k.speed * 0.6)) {
          h.state = h.route ? 'patrol' : 'sleep';
          if (!h.route) this.events.push({ type: 'sleep' });
        }
        break;
      case 'patrol':
        if (!h.path.length) {
          h.wp = (h.wp + 1) % h.route.length;
          h.path = this.findPath(h.x, h.y, h.route[h.wp].x, h.route[h.wp].y, true);
        }
        this.follow(h, k.speed * 0.5);
        break;
    }

    if (h.state !== 'sleep' && h.state !== 'wake' && d < 6.5) {
      this.state = 'caught';
      this.caughtBy = h;
      this.events.push({ type: 'caught' });
    }
  };

  World.prototype.clearLine = function (ax, ay, bx, by) {
    var d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 3);
    for (var i = 1; i < n; i++) if (this.solid(this.tileAt(ax + (bx - ax) * i / n, ay + (by - ay) * i / n))) return false;
    return true;
  };

  World.prototype.updateCrystals = function () {
    var i, c;
    for (i = 0; i < this.crystals.length; i++) {
      c = this.crystals[i];
      c.glow = Math.max(0, c.glow - DT / 7);   // lit for exactly as long as it counts
      if (c.cool > 0) c.cool -= DT;
      if (c.pending > 0) {
        c.pending -= DT;
        if (c.pending <= 0) {
          this.fields[CH.GOLD].emit(c.x, c.y, 0.95, 4.5);
          c.rung = this.time; c.glow = 1;
          this.events.push({ type: 'crystal', i: i, x: c.x, y: c.y });
        }
        continue;
      }
      if (c.cool > 0) continue;
      // listen just outside the crystal, which is itself solid
      var best = 0;
      [[-7, 0], [7, 0], [0, -7], [0, 7]].forEach(function (o) {
        var x = c.x + o[0], y = c.y + o[1];
        best = Math.max(best, this.voice(x, y), this.fields[CH.PEBBLE].hear(x, y));
      }, this);
      if (best > 0.075) { c.pending = 0.22; c.cool = 3.0; }
    }
    if (!this.doorOpen && this.doorTiles.length && this.crystals.length) {
      var t = this.time;
      if (this.crystals.every(function (c) { return t - c.rung < 7; })) {
        this.doorOpen = true;
        this.buildMaterial();
        this.events.push({ type: 'door' });
      }
    }
  };

  World.prototype.updateItem = function () {
    var p = this.player, it = this.item;
    if (!it) return;
    if (it.cool > 0) it.cool -= DT;
    var a = Math.max(this.voice(it.x, it.y), this.fields[CH.PEBBLE].hear(it.x, it.y));
    if (a > 0.035 && it.cool <= 0) {
      it.cool = 2.2;
      this.fields[CH.GOLD].emit(it.x, it.y, 0.22, 3.6, 30);
      this.events.push({ type: 'twinkle', x: it.x, y: it.y });
    }
    if (Math.hypot(p.x - it.x, p.y - it.y) < 7) {
      this.fields[CH.GOLD].emit(it.x, it.y, 0.8);
      this.item = null;
      this.itemTaken = true;
      if (this.def.precious) { this.carried = this.def.item; this.carrying = true; }
      this.events.push({ type: 'pickup', precious: !!this.def.precious });
    }
  };

  World.prototype.updateHome = function () {
    var p = this.player, n = this.nest;
    if (!this.carried || !n || Math.hypot(p.x - n.x, p.y - n.y) > 14) return;
    this.delivered = this.carried;
    this.carried = null;
    this.carrying = false;
    this.events.push({ type: 'home', item: this.delivered });
  };

  World.prototype.updateGift = function () {
    var g = this.gift, p = this.player;
    if (!g) return;
    if (this.tick % 90 === 0) this.fields[CH.GOLD].emit(g.x, g.y, 0.2, 3.6);
    if (Math.hypot(p.x - g.x, p.y - g.y) < 7) {
      this.fields[CH.GOLD].emit(g.x, g.y, 0.9);
      this.gained = this.def.gift;
      this.gift = null;
      if (this.gained === 'pebble') this.pebbleCount = POUCH;
      this.events.push({ type: 'gift', gift: this.gained });
    }
  };

  World.prototype.updateFriend = function () {
    var f = this.friend, p = this.player;
    if (!f) return;
    if (f.cool > 0) f.cool -= DT;
    if (f.reply > 0) {
      f.reply -= DT;
      if (f.reply <= 0) {
        this.fields[CH.GOLD].emit(f.x, f.y, f.following ? 0.35 : 1.15, 4.0);
        this.events.push({ type: 'reply', x: f.x, y: f.y, following: f.following });
      }
    }
    // it answers every call of yours, from wherever it is
    if (this.lastCall.t > -1 && Math.abs(this.time - this.lastCall.t - 0.9) < DT / 2 && f.cool <= 0) {
      f.reply = 0.05; f.cool = 1.6;
    }
    var d = Math.hypot(p.x - f.x, p.y - f.y);
    if (!f.following) {
      if (d < 9) {
        f.following = true; this.carrying = true;
        f.trail = [{ x: p.x, y: p.y }];
        this.events.push({ type: 'found' });
      }
    } else {
      var last = f.trail[f.trail.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 2) f.trail.push({ x: p.x, y: p.y });
      // walk the player's own footsteps, so it can never get stuck
      var guard = 0;
      while (d > 9 && f.trail.length && guard++ < 3) {
        var w = f.trail[0], dx = w.x - f.x, dy = w.y - f.y, dd = Math.hypot(dx, dy), s = SPEED * 1.05 * DT;
        if (dd <= s) { f.x = w.x; f.y = w.y; f.trail.shift(); }
        else { f.x += dx / dd * s; f.y += dy / dd * s; if (Math.abs(dx) > 0.3) f.face = dx > 0 ? 1 : -1; break; }
      }
    }
  };

  World.prototype.update = function (input) {
    if (this.state !== 'play') { this.stepWaves(); this.time += DT; return; }
    input = input || {};
    this.time += DT;
    this.tick++;
    if (this.callCooldown > 0) this.callCooldown -= DT;
    if (this.pebbleCooldown > 0) this.pebbleCooldown -= DT;
    if (this.humCooldown > 0) this.humCooldown -= DT;
    if (input.call !== undefined && input.call !== null) this.call(input.call);
    if (input.throwAt) this.throwPebble(input.throwAt.x, input.throwAt.y);
    if (input.hum) this.lowHum();
    this.updatePlayer(input);
    this.updatePebbles();
    this.updateFalls();
    this.stepWaves();
    for (var i = 0; i < this.hunters.length && this.state === 'play'; i++) this.updateHunter(this.hunters[i]);
    this.updateCrystals();
    this.updateItem();
    this.updateGift();
    this.updateHome();
    this.updateFriend();
    this.updateEchoes();
    if (this.state === 'play') this.checkExit();
  };

  World.prototype.checkExit = function () {
    var p = this.player;
    var side = p.x <= 4 ? 'west' : p.x >= Sim.W - 4 ? 'east' : p.y <= 4 ? 'north' : p.y >= Sim.H - 4 ? 'south' : null;
    if (!side) return;
    this.state = 'left';
    this.exit = { side: side, x: p.x, y: p.y };
  };

  World.prototype.stepWaves = function () {
    for (var s = 0; s < STEPS; s++) {
      for (var c = 0; c < 4; c++) this.fields[c].step();
      this.hum.step();
      this.mist.step();
    }
  };

  // A creature is only seen where sound last touched it.
  World.prototype.updateEchoes = function () {
    for (var i = 0; i < this.hunters.length; i++) {
      var h = this.hunters[i];
      var a = Math.max(this.voice(h.x, h.y), this.fields[1].hear(h.x, h.y), this.fields[2].hear(h.x, h.y));
      if (a > 0.022 && (!h.echo || this.time - h.echo.t > 0.35)) {
        h.echo = { x: h.x, y: h.y, t: this.time, face: h.face, state: h.state, strength: Math.min(1, a * 9) };
      }
    }
  };

  var api = { World: World, T: T, TW: TW, TH: TH, DT: DT, CH: CH, KINDS: KINDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Game = api;
})(this);
