/* HUSHLING — 2D finite-difference wave field.
   u_tt = c^2 * laplacian(u) - damping, on a 320x200 grid.
   Walls are Neumann (reflecting) boundaries: a wall neighbour is replaced by the
   cell itself, so energy bounces back and also diffracts round corners. */
(function (root) {
  'use strict';

  var W = 320, H = 200, N = W * H;

  // material ids
  var AIR = 0, WALL = 1, WATER = 2, MOSS = 3;
  // per-material: c2 (Courant^2, must be < 0.5), keep (velocity kept), loss (amplitude kept per step)
  var MAT = [];
  MAT[AIR]   = { c2: 0.46, keep: 0.9990, loss: 0.99650 };
  MAT[WALL]  = { c2: 0,    keep: 0,      loss: 0 };
  MAT[WATER] = { c2: 0.22, keep: 0.962,  loss: 0.9840 };
  MAT[MOSS]  = { c2: 0.40, keep: 0.952,  loss: 0.9790 };

  function Grid() {
    this.mat = new Uint8Array(N);
    this.c2 = new Float32Array(N);
    this.keep = new Float32Array(N);
    this.loss = new Float32Array(N);
    this.nl = new Int32Array(N); this.nr = new Int32Array(N);
    this.nu = new Int32Array(N); this.nd = new Int32Array(N);
    this.cells = new Int32Array(N); this.count = 0;
    this.version = 0;
  }

  // Recompute lookup tables after this.mat changes.
  Grid.prototype.rebuild = function () {
    var m = this.mat, n = 0, x, y, i;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = y * W + x;
      var t = m[i], p = MAT[t];
      this.c2[i] = p.c2; this.keep[i] = p.keep; this.loss[i] = p.loss;
      if (t === WALL) continue;
      this.cells[n++] = i;
      this.nl[i] = (x > 0 && m[i - 1] !== WALL) ? i - 1 : i;
      this.nr[i] = (x < W - 1 && m[i + 1] !== WALL) ? i + 1 : i;
      this.nu[i] = (y > 0 && m[i - W] !== WALL) ? i - W : i;
      this.nd[i] = (y < H - 1 && m[i + W] !== WALL) ? i + W : i;
    }
    this.count = n;
    this.version++;
  };

  function Field(grid) {
    this.g = grid;
    this.u = new Float32Array(N);
    this.p = new Float32Array(N);
    this.sources = [];
    this.live = 0; // steps of activity remaining; a silent field costs nothing
  }

  // A chirp is a smooth bipolar pulse (derivative of a gaussian) injected into a
  // small disc, so it has no DC component and leaves a clean ring.
  Field.prototype.emit = function (x, y, amp, sigma, delaySteps) {
    this.sources.push({ x: x | 0, y: y | 0, amp: amp, s: sigma || 4.2, t: -(delaySteps || 0) });
    this.live = 900 + (delaySteps || 0);
  };

  Field.prototype.clear = function () {
    this.u.fill(0); this.p.fill(0); this.sources.length = 0; this.live = 0;
  };

  Field.prototype.step = function () {
    if (this.live <= 0) return false;
    this.live--;
    if (this.live === 0) { this.clear(); return false; }
    var g = this.g, u = this.u, p = this.p;
    var cells = g.cells, c2 = g.c2, keep = g.keep, loss = g.loss;
    var nl = g.nl, nr = g.nr, nu = g.nu, nd = g.nd;
    for (var k = 0, n = g.count; k < n; k++) {
      var i = cells[k], v = u[i];
      var nv = (v + (v - p[i]) * keep[i] + c2[i] * (u[nl[i]] + u[nr[i]] + u[nu[i]] + u[nd[i]] - 4 * v)) * loss[i];
      p[i] = (nv > 1e-7 || nv < -1e-7) ? nv : 0;
    }
    this.u = p; this.p = u;

    var src = this.sources, cur = this.u;
    for (var s = src.length - 1; s >= 0; s--) {
      var e = src[s];
      e.t++;
      if (e.t <= 0) continue;
      var tau = (e.t - 3 * e.s) / e.s;
      var val = -tau * Math.exp(-0.5 * tau * tau) * e.amp;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var r2 = dx * dx + dy * dy;
        if (r2 > 5) continue;
        var xx = e.x + dx, yy = e.y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        var j = yy * W + xx;
        if (g.mat[j] === WALL) continue;
        cur[j] += val * (1 - r2 / 7) * 0.22;
      }
      if (e.t > 6 * e.s) src.splice(s, 1);
    }
    return true;
  };

  // Largest |u| in a 3x3 neighbourhood: what a creature standing here hears.
  Field.prototype.hear = function (x, y) {
    if (this.live <= 0) return 0;
    x = x | 0; y = y | 0;
    var best = 0, u = this.u;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var xx = x + dx * 2, yy = y + dy * 2;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      var a = Math.abs(u[yy * W + xx]);
      if (a > best) best = a;
    }
    return best;
  };

  var api = { W: W, H: H, N: N, AIR: AIR, WALL: WALL, WATER: WATER, MOSS: MOSS, MAT: MAT, Grid: Grid, Field: Field };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sim = api;
})(this);
