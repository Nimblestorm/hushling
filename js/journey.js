/* Progress, saving and moving between rooms. No DOM. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var Rooms = node ? require('./rooms.js') : root.Rooms;
  var Game = node ? require('./world.js') : root.Game;
  var Chart = node ? require('./chart.js') : root.Chart;
  var KEY = 'hushling-full';

  function fresh() { return { v: 1, room: 'nest', entry: null, satchel: [], taken: {}, doors: {}, heard: {}, visited: {}, has: {}, carrying: null }; }

  function Journey(storage) {
    this.storage = storage;
    this.data = fresh();
    this.saved = false;
    try {
      var d = JSON.parse(storage.getItem(KEY));
      var obj = function (o) { return !!o && typeof o === 'object' && !Array.isArray(o); };
      if (d && d.v === 1 && typeof d.room === 'string' && Object.prototype.hasOwnProperty.call(Rooms.all, d.room)) {
        var n = fresh(), e = d.entry;
        if (Array.isArray(d.satchel)) n.satchel = d.satchel.filter(function (s) { return typeof s === 'string'; });
        if (obj(d.taken)) n.taken = d.taken;
        if (obj(d.doors)) n.doors = d.doors;
        if (obj(d.visited)) n.visited = d.visited;
        if (obj(d.has)) n.has = d.has;
        if (typeof d.carrying === 'string') n.carrying = d.carrying;
        if (obj(d.heard)) Object.keys(Rooms.all).forEach(function (id) {
          if (typeof d.heard[id] === 'string' && /^[01]{640}$/.test(d.heard[id])) n.heard[id] = d.heard[id];
        });
        // a bad or missing entry sends you to the nest, keeping what you have collected
        if (obj(e) && Number.isFinite(e.x) && Number.isFinite(e.y) && e.x > 4 && e.x < 316 && e.y > 4 && e.y < 196) {
          n.room = d.room; n.entry = { x: e.x, y: e.y };
        }
        this.data = n; this.saved = true;
      }
    } catch (e) { /* unreadable save or private mode: start fresh */ }
  }
  Journey.prototype.hasSave = function () { return this.saved; };
  Journey.prototype.save = function () {
    this.saved = true;
    try { this.storage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* play on without saving */ }
  };
  Journey.prototype.reset = function () { this.data = fresh(); this.save(); };
  Journey.prototype.enter = function () {
    var d = this.data;
    d.visited[d.room] = true;
    return new Game.World(Rooms.all[d.room], { entry: d.entry, taken: !!d.taken[d.room], doorOpen: !!d.doors[d.room], assists: this.assists, has: d.has, carried: d.carrying });
  };
  Journey.prototype.note = function (world) {
    var d = this.data, id = world.def.id, changed = false;
    if (world.def.item && world.itemTaken && !d.taken[id]) {
      d.taken[id] = true;
      // precious things are carried by hand until they reach the nest
      if (world.def.precious) d.carrying = world.def.item; else d.satchel.push(world.def.item);
      changed = true;
    }
    if (world.delivered && d.carrying === world.delivered) { d.satchel.push(d.carrying); d.carrying = null; changed = true; }
    if (world.doorOpen && !d.doors[id]) { d.doors[id] = true; changed = true; }
    if (world.gained && !d.has[world.gained]) { d.has[world.gained] = true; changed = true; }
    if (changed) this.save();
  };
  Journey.prototype.hear = function (world) {
    var id = world.def.id, before = this.data.heard[id], after = Chart.record(before, world);
    if (after === before || after.indexOf('1') < 0) return false;
    this.data.heard[id] = after;
    return true;
  };
  Journey.prototype.travel = function (world) {
    this.note(world);
    this.data.room = world.def.exits[world.exit.side];
    this.data.entry = Rooms.arrive(world.exit.side, world.exit.x, world.exit.y);
    this.save();
    return this.enter();
  };

  if (node) module.exports = Journey;
  else root.Journey = Journey;
})(this);
