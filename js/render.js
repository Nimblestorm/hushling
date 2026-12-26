/* HUSHLING renderer. The cave itself is one fragment shader fed by the wave
   field; creatures and props are drawn on a 2D canvas above it. */
(function (root) {
  'use strict';
  var Sim = root.Sim;
  var W = Sim.W, H = Sim.H, N = Sim.N, S = 4; // screen pixels per cell

  var VS = '#version 300 es\n' +
    'out vec2 uv; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2);' +
    ' uv = vec2(p.x, 1.0-p.y); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }';

  var FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 frag;
uniform sampler2D uMem, uWave, uMat;
uniform vec2 uPlayer, uNest;
uniform float uTime, uReveal, uFade, uGain;

const vec2 SZ = vec2(320.0, 200.0);
const vec3 C0 = vec3(0.52, 0.82, 1.00);
const vec3 C1 = vec3(1.00, 0.76, 0.32);
const vec3 C2 = vec3(0.50, 1.00, 0.66);
const vec3 C3 = vec3(1.00, 0.28, 0.24);

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float dots(vec2 p){
  vec2 i = floor(p), f = fract(p) - 0.5;
  vec2 j = vec2(hash(i + 3.1), hash(i + 9.7)) - 0.5;
  float h = hash(i);
  return step(0.55, h) * smoothstep(0.24, 0.05, length(f - j*0.5)) * (h - 0.35) * 1.8;
}
vec4 inten(vec4 e){ return pow(clamp((e - 0.011) / 0.14, 0.0, 1.0), vec4(0.72)); }
vec3 tint(vec4 i){ return C0*i.r + C1*i.g + C2*i.b + C3*i.a; }
vec4 mat(vec2 c){ return texture(uMat, c / SZ); }

void main(){
  vec2 c = uv * SZ;                                   // position in wave cells
  vec2 wob = vec2(noise(c*0.23), noise(c*0.23 + 17.3)) - 0.5;
  vec2 w = c + wob * 2.1;                             // ragged, hand-cut rock
  vec4 m = mat(w);
  float wall = smoothstep(0.40, 0.60, m.r);

  vec4 mem = texture(uMem, c / SZ);
  vec4 wav = abs(texture(uWave, c / SZ)) * uGain;

  // rock is lit by whatever air around it has heard sound
  vec4 near = vec4(0.0), far = vec4(0.0);
  float open1 = 0.0, open2 = 0.0;
  float spin = hash(floor(c*4.0)) * 0.52;            // jitter hides the sample pattern
  for (int k = 0; k < 12; k++) {
    float a = float(k) * 0.523599 + spin;
    vec2 d = vec2(cos(a), sin(a));
    vec2 p1 = w + d*1.8, p2 = w + d*(3.6 + 1.6*hash(floor(c*4.0) + float(k)));
    near = max(near, texture(uMem, p1 / SZ)); far = max(far, texture(uMem, p2 / SZ));
    open1 += 1.0 - smoothstep(0.35, 0.65, mat(p1).r);
    open2 += 1.0 - smoothstep(0.35, 0.65, mat(p2).r);
  }
  vec4 rockLight = inten(max(near, far*0.75) * 1.35);
  float rim = clamp(open1 / 3.6, 0.0, 1.0);
  float band = clamp(open2 / 4.2, 0.0, 1.0);
  float grain = noise(c*0.55)*0.6 + noise(c*1.7)*0.4;
  float strata = smoothstep(0.42, 0.5, abs(fract(noise(c*0.06)*7.0 + c.y*0.04) - 0.5));
  vec3 rockCol = tint(rockLight) * (rim*(0.95 + grain*0.45) + band*(1.0-rim)*(0.20 + 0.22*grain + 0.18*strata));

  vec4 lit = inten(mem);
  float peb = dots(c*0.42) + 0.7*dots(c*0.9 + 31.0) + 0.25*smoothstep(0.55, 0.9, noise(c*0.11));
  vec3 floorCol = tint(lit) * (0.055 + peb*0.36);

  // still water: slow glints
  vec4 pool = mat(c + (vec2(noise(c*0.13 + 5.0), noise(c*0.13 + 41.0)) - 0.5)*5.5 + wob*2.0); // soft shorelines
  float water = smoothstep(0.35, 0.65, pool.g);
  float rip = sin(c.y*1.25 + sin(c.x*0.17 + uTime*0.9)*2.3 + noise(c*0.12 + uTime*0.15)*6.0);
  vec3 waterCol = tint(lit) * (0.10 + 0.42*smoothstep(0.82, 1.0, rip)) * vec3(0.55, 0.8, 1.25)
                + vec3(0.004, 0.012, 0.028);
  floorCol = mix(floorCol, waterCol, water);

  // moss: soft tufts
  float moss = smoothstep(0.35, 0.65, pool.b);
  float tuft = smoothstep(0.45, 0.85, noise(c*0.9)*0.65 + noise(c*2.3)*0.35);
  vec3 mossCol = (tint(lit)*0.30 + vec3(dot(lit, vec4(0.25)))*0.15) * vec3(0.45, 1.0, 0.45) * (0.25 + tuft*1.5)
               + vec3(0.002, 0.008, 0.003) * tuft;
  floorCol = mix(floorCol, mossCol, moss);

  vec3 col = mix(floorCol, rockCol, wall);

  // the travelling wavefront itself
  vec4 front = pow(clamp((wav - 0.006) * 4.2, 0.0, 1.0), vec4(1.25));
  col += tint(front) * (1.0 - wall) * 0.58;

  // cheap bloom
  vec4 bl = vec4(0.0);
  for (int k = 0; k < 6; k++) {
    float a = float(k) * 1.0472 + 0.5;
    bl += texture(uWave, (c + vec2(cos(a), sin(a))*4.5) / SZ) * texture(uWave, (c + vec2(cos(a), sin(a))*4.5) / SZ);
  }
  col += tint(clamp(sqrt(bl/6.0)*1.3, 0.0, 1.0)) * 0.10;

  // faint memory of rock you have already heard
  col += vec3(0.028, 0.042, 0.072) * m.a * wall * rim;

  // you can always feel what is right beside you; home is always faintly warm
  float dp = distance(c, uPlayer);
  float feel = exp(-dp*dp/150.0);
  col += C0 * feel * (wall*rim*0.30 + (1.0-wall)*(0.035 + peb*0.09));
  float dn = distance(c, uNest);
  col += vec3(1.0, 0.62, 0.28) * exp(-dn*dn/70.0) * (0.10 + 0.02*sin(uTime*1.7)) * (1.0-wall);

  col += vec3(uReveal) * (wall*(rim*0.5+0.12) + (1.0-wall)*0.03);
  col += vec3(0.006, 0.009, 0.018);
  vec2 q = uv - 0.5;
  col *= 1.0 - dot(q, q)*0.55;
  col = col / (1.0 + col*0.28) * 1.18;               // soft shoulder
  col += (hash(c*7.0 + fract(uTime)) - 0.5) / 180.0;  // film grain hides banding
  frag = vec4(col * uFade, 1.0);
}`;

  function Renderer(glCanvas, fxCanvas) {
    this.fx = fxCanvas.getContext('2d');
    var gl = glCanvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This game needs WebGL2.');
    this.gl = gl;
    this.mem = new Float32Array(N * 4);
    this.wave = new Float32Array(N * 4);
    this.matData = new Uint8Array(N * 4);
    this.seen = new Uint8Array(N);
    this.matVersion = -1; this.matGrid = null;
    this.frame = 0;

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var pr = gl.createProgram();
    gl.attachShader(pr, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    this.loc = {};
    ['uMem', 'uWave', 'uMat', 'uPlayer', 'uNest', 'uTime', 'uReveal', 'uFade', 'uGain'].forEach(function (n) {
      this.loc[n] = gl.getUniformLocation(pr, n);
    }, this);
    gl.uniform1i(this.loc.uMem, 0); gl.uniform1i(this.loc.uWave, 1); gl.uniform1i(this.loc.uMat, 2);
    this.tex = [0, 1, 2].map(function (unit) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (unit < 2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return t;
    });
  }

  Renderer.prototype.reset = function (keepMemory) {
    this.mem.fill(0); this.wave.fill(0); if (!keepMemory) this.seen.fill(0); this.matVersion = -1;
  };

  // Called once per simulation tick: afterglow = max(old * decay, |wave|).
  Renderer.prototype.absorb = function (fields, fast, extra) {
    var mem = this.mem, decay = fast ? [fast, fast, fast, fast] : this.longGlow ? [0.9945, 0.995, 0.9942, 0.985] : [0.9885, 0.989, 0.988, 0.972];
    for (var c = 0; c < 4; c++) {
      var f = fields[c], d = decay[c], u = f.u, i, j;
      if (f.live > 0) {
        for (i = 0, j = c; i < N; i++, j += 4) {
          var a = u[i]; if (a < 0) a = -a;
          var m = mem[j] * d;
          mem[j] = a > m ? a : m;
        }
      } else {
        for (j = c; j < N * 4; j += 4) mem[j] = mem[j] > 0.001 ? mem[j] * d : 0;
      }
    }
    // the low hum and falling water light the cave the colour of your own voice
    (extra || []).forEach(function (f) {
      if (f.live > 0) for (var k = 0; k < N; k++) {
        var v = Math.abs(f.u[k]);
        if (v > mem[k * 4]) mem[k * 4] = v;
      }
    });
  };

  Renderer.prototype.light = function (x, y, ch) {
    var i = ((y | 0) * W + (x | 0)) * 4;
    if (i < 0 || i >= N * 4) return 0;
    var m = this.mem, e;
    if (ch === undefined) e = Math.max(m[i], m[i + 1], m[i + 2]);
    else e = m[i + ch];
    e = (e - 0.011) / 0.14;
    return e <= 0 ? 0 : e >= 1 ? 1 : Math.pow(e, 0.72);
  };
  // light reaching a solid object, sampled around it
  Renderer.prototype.lightAround = function (x, y, r, ch) {
    return Math.max(this.light(x - r, y, ch), this.light(x + r, y, ch), this.light(x, y - r, ch), this.light(x, y + r, ch));
  };

  Renderer.prototype.drawField = function (grid, fields, opt) {
    var gl = this.gl, i, j, c;
    var wave = this.wave;
    for (c = 0; c < 4; c++) {
      var u = fields[c].u;
      for (i = 0, j = c; i < N; i++, j += 4) wave[j] = u[i];
    }
    (opt.extra || []).forEach(function (f) { if (f.live > 0) for (var k = 0; k < N; k++) wave[k * 4] += f.u[k]; });
    var matDirty = this.matVersion !== grid.version || this.matGrid !== grid;
    this.frame++;
    if (matDirty || this.frame % 8 === 0) {
      var md = this.matData, m = grid.mat, seen = this.seen, mem = this.mem;
      for (i = 0, j = 0; i < N; i++, j += 4) {
        var t = m[i];
        md[j] = t === 1 ? 255 : 0; md[j + 1] = t === 2 ? 255 : 0; md[j + 2] = t === 3 ? 255 : 0;
        if (mem[j] > 0.03 && seen[i] < 255) {
          seen[i] = 255;
          // spread into neighbouring rock so it can be remembered
          for (var dy = -3; dy <= 3; dy++) for (var dx = -3; dx <= 3; dx++) {
            var k = i + dy * W + dx;
            if (k >= 0 && k < N && m[k] === 1) seen[k] = 255;
          }
        }
        md[j + 3] = seen[i];
      }
      this.matVersion = grid.version; this.matGrid = grid;
      gl.activeTexture(gl.TEXTURE2);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, md);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, this.mem);
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, wave);
    gl.uniform2f(this.loc.uPlayer, opt.player ? opt.player.x : -999, opt.player ? opt.player.y : -999);
    gl.uniform2f(this.loc.uNest, opt.nest ? opt.nest.x : -999, opt.nest ? opt.nest.y : -999);
    gl.uniform1f(this.loc.uTime, opt.time);
    gl.uniform1f(this.loc.uReveal, opt.reveal || 0);
    gl.uniform1f(this.loc.uGain, opt.gain || 1);
    gl.uniform1f(this.loc.uFade, opt.fade === undefined ? 1 : opt.fade);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* ---------------- sprites (drawn in screen pixels) ---------------- */

  function ellipse(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); }

  // The Hushling: a small round thing that is mostly ears.
  function hushling(g, x, y, o) {
    var s = o.scale || 1, t = o.time, perk = o.perk || 0, walk = o.moving ? Math.sin(t * 16) : 0;
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    var bob = o.moving ? Math.abs(walk) * -2 : Math.sin(t * 2.2) * 0.8;
    // glow
    var gr = g.createRadialGradient(0, 0, 3, 0, 0, 34);
    gr.addColorStop(0, o.glow || 'rgba(150,200,255,0.30)'); gr.addColorStop(1, 'rgba(150,200,255,0)');
    g.fillStyle = gr; ellipse(g, 0, 0, 34, 34); g.fill();
    g.translate(0, bob);
    g.scale(o.face < 0 ? -1 : 1, 1);
    if (o.sneaking) g.scale(1.08, 0.84);
    // tail
    g.strokeStyle = o.fur || '#aac6ee'; g.lineCap = 'round'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(-9, 5); g.quadraticCurveTo(-20, 8 + Math.sin(t * 3) * 3, -17, -3); g.stroke();
    g.fillStyle = '#fff4d8'; ellipse(g, -17, -3, 2.8, 2.8); g.fill();
    // ears
    [-1, 1].forEach(function (side) {
      g.save();
      g.translate(side * 6, -7);
      g.rotate(side * (0.55 - perk * 0.4) + Math.sin(t * 2.6 + side) * 0.05 - walk * 0.05 * side);
      g.fillStyle = o.fur || '#aac6ee'; ellipse(g, 0, -9, 4.6, 11 + perk * 2); g.fill();
      g.fillStyle = '#5b6f9e'; ellipse(g, 0, -9, 2.2, 7 + perk * 2); g.fill();
      g.restore();
    });
    // body
    g.fillStyle = o.fur || '#aac6ee'; ellipse(g, 0, 1, 12, 11); g.fill();
    g.fillStyle = '#dbe8ff'; ellipse(g, 1.5, 5, 7, 5.5); g.fill();
    // feet
    g.fillStyle = '#7f97c4';
    ellipse(g, -5 + walk * 3, 11, 3.6, 2.2); g.fill();
    ellipse(g, 6 - walk * 3, 11, 3.6, 2.2); g.fill();
    // eyes: shut tight unless calling (blind anyway; it is polite)
    g.strokeStyle = '#1b2440'; g.fillStyle = '#1b2440'; g.lineWidth = 1.6;
    if (perk > 0.25 || o.open) {
      ellipse(g, -2.5, -1, 1.9, 2.4); g.fill(); ellipse(g, 6.5, -1, 1.9, 2.4); g.fill();
      g.fillStyle = '#fff'; ellipse(g, -2, -2, 0.7, 0.7); g.fill(); ellipse(g, 7, -2, 0.7, 0.7); g.fill();
    } else {
      g.beginPath(); g.arc(-2.5, -2, 2.3, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      g.beginPath(); g.arc(6.5, -2, 2.3, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
    if (perk > 0.25) { g.fillStyle = '#1b2440'; ellipse(g, 2.5, 4, 1.8, 1.5 + perk * 2); g.fill(); }
    g.restore();
  }

  // Hunters are only ever drawn as echoes: line-art where sound last found them.
  function hunter(g, kind, x, y, face, state, t, alpha, live) {
    g.save();
    g.translate(x, y);
    g.scale(face < 0 ? -1 : 1, 1);
    g.globalAlpha = alpha;
    var awake = state !== 'sleep';
    var col = awake && state !== 'patrol' ? '#ff6a5a' : state === 'patrol' ? '#ffb08a' : '#b9a6ff';
    g.strokeStyle = col; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    g.fillStyle = 'rgba(30,8,20,0.82)';
    var i, a, r;
    var size = kind === 'L' ? 1.55 : kind === 'p' ? 1.1 : 1.15;
    g.scale(size, size);
    if (kind === 's' && !awake) {
      // a sleeping heap, breathing
      var br = 1 + Math.sin(t * 1.8) * 0.05;
      g.beginPath(); g.moveTo(-17, 10);
      g.bezierCurveTo(-21, -9 * br, -4, -16 * br, 6, -11 * br);
      g.bezierCurveTo(19, -6, 20, 6, 14, 10); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.arc(9, 2, 3, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      g.beginPath(); g.moveTo(-13, -5); g.lineTo(-10, -12); g.lineTo(-7, -8); g.lineTo(-3, -14); g.lineTo(0, -9); g.stroke();
    } else {
      // spiny body on jointed legs
      var walk = state === 'patrol' || state === 'hunt' || state === 'return';
      var legs = kind === 'L' ? 3 : 2;
      for (i = -legs; i <= legs; i++) {
        if (i === 0) continue;
        var sw = walk ? Math.sin(t * 11 + i * 2) * 3 : 0;
        g.beginPath(); g.moveTo(i * 4, 2); g.lineTo(i * 8 + sw, -1 + Math.abs(i)); g.lineTo(i * 8.5 + sw, 14); g.stroke();
      }
      g.beginPath();
      for (i = 0; i <= 20; i++) {
        a = i / 20 * Math.PI * 2;
        r = 11 + (i % 2 ? 3.5 : 0);
        var px = Math.cos(a) * r, py = Math.sin(a) * r * 0.82 - 2;
        if (i) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.closePath(); g.fill(); g.stroke();
      if (kind === 'L') {
        // the Listener is all ears
        for (i = 1; i <= 3; i++) {
          g.globalAlpha = alpha * (1 - i * 0.22);
          g.beginPath(); g.arc(-9, -9, 4 + i * 4, Math.PI * 0.85, Math.PI * 1.65); g.stroke();
          g.beginPath(); g.arc(9, -9, 4 + i * 4, Math.PI * 1.35, Math.PI * 2.15); g.stroke();
        }
        g.globalAlpha = alpha;
      }
      g.fillStyle = col;
      if (kind !== 'L') { ellipse(g, -3, -3, 2, 2.6); g.fill(); ellipse(g, 6, -3, 2, 2.6); g.fill(); }
      g.beginPath(); g.moveTo(-5, 3); g.lineTo(-2, 6); g.lineTo(1, 3); g.lineTo(4, 6); g.lineTo(7, 3); g.stroke();
    }
    g.restore();
    if (live && (state === 'wake' || state === 'hunt' || state === 'search')) {
      g.save(); g.globalAlpha = Math.min(1, alpha + 0.3);
      g.fillStyle = '#ffd2c8'; g.font = 'bold 22px Georgia'; g.textAlign = 'center';
      g.fillText(state === 'search' ? '?' : '!', x, y - 28); g.restore();
    }
  }

  // The keepsakes.
  function keepsake(g, name, x, y, s) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    var i;
    if (name === 'button') {
      g.fillStyle = '#e8b45a'; g.strokeStyle = '#fff0c4'; ellipse(g, 0, 0, 10, 10); g.fill(); g.stroke();
      ellipse(g, 0, 0, 7, 7); g.stroke();
      g.fillStyle = '#4a3010'; [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]].forEach(function (p) { ellipse(g, p[0], p[1], 1.5, 1.5); g.fill(); });
    } else if (name === 'thimble') {
      g.fillStyle = '#c9d3e0'; g.strokeStyle = '#fff';
      g.beginPath(); g.moveTo(-8, 9); g.lineTo(-6, -3); g.quadraticCurveTo(0, -13, 6, -3); g.lineTo(8, 9); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#66758c'; for (i = 0; i < 9; i++) { ellipse(g, -4 + (i % 3) * 4, -5 + ((i / 3) | 0) * 4, 0.9, 0.9); g.fill(); }
      g.strokeStyle = '#8c9bb3'; g.beginPath(); g.moveTo(-8, 6); g.lineTo(8, 6); g.stroke();
    } else if (name === 'marble') {
      var gr = g.createRadialGradient(-3, -3, 1, 0, 0, 10);
      gr.addColorStop(0, '#eaffe8'); gr.addColorStop(0.35, '#58d98a'); gr.addColorStop(1, '#0d5a3c');
      g.fillStyle = gr; ellipse(g, 0, 0, 10, 10); g.fill();
      g.strokeStyle = 'rgba(230,255,220,0.8)'; g.beginPath(); g.moveTo(-5, 4); g.quadraticCurveTo(1, -2, 4, 5); g.stroke();
    } else if (name === 'key') {
      g.strokeStyle = '#ffd56b'; g.lineWidth = 3;
      ellipse(g, -5, 0, 5, 5); g.stroke();
      g.beginPath(); g.moveTo(0, 0); g.lineTo(11, 0); g.moveTo(7, 0); g.lineTo(7, 5); g.moveTo(11, 0); g.lineTo(11, 5); g.stroke();
    } else if (name === 'bell') {
      g.fillStyle = '#d8dde8'; g.strokeStyle = '#fff';
      g.beginPath(); g.moveTo(-10, 6); g.quadraticCurveTo(-6, 3, -6, -3); g.quadraticCurveTo(-5, -10, 0, -10);
      g.quadraticCurveTo(5, -10, 6, -3); g.quadraticCurveTo(6, 3, 10, 6); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#ffd56b'; ellipse(g, 0, 9, 2.6, 2.6); g.fill(); ellipse(g, 0, -11, 2, 2); g.stroke();
    } else if (name === 'feather') {
      g.rotate(0.7);
      g.fillStyle = '#4ba3ff'; g.strokeStyle = '#bfe0ff';
      g.beginPath(); g.moveTo(0, -13); g.quadraticCurveTo(9, -5, 3, 8); g.lineTo(0, 7); g.lineTo(-3, 8); g.quadraticCurveTo(-9, -5, 0, -13); g.fill();
      g.beginPath(); g.moveTo(0, -11); g.lineTo(0, 13); g.stroke();
      for (i = -6; i < 6; i += 4) { g.beginPath(); g.moveTo(0, i); g.lineTo(5, i - 4); g.moveTo(0, i); g.lineTo(-5, i - 4); g.stroke(); }
    } else if (name === 'ribbon') {
      g.strokeStyle = '#ff5d6c'; g.fillStyle = '#d92f48'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-14, -12, -14, 8, 0, 0); g.bezierCurveTo(14, -12, 14, 8, 0, 0); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-3, 8, -8, 12); g.moveTo(0, 0); g.quadraticCurveTo(5, 6, 6, 13); g.stroke();
      g.fillStyle = '#ffd0d5'; ellipse(g, 0, 0, 3, 3); g.fill();
    }
    g.restore();
  }

  function nest(g, x, y, t, have) {
    g.save(); g.translate(x, y);
    var gr = g.createRadialGradient(0, 4, 2, 0, 4, 34);
    gr.addColorStop(0, 'rgba(255,180,90,0.34)'); gr.addColorStop(1, 'rgba(255,160,70,0)');
    g.fillStyle = gr; ellipse(g, 0, 4, 34, 30); g.fill();
    g.lineWidth = 1.6; g.lineCap = 'round';
    for (var i = 0; i < 26; i++) {
      var a = i * 0.93, r = 14 + (i % 4) * 1.6;
      g.strokeStyle = i % 3 ? '#8a5f34' : '#c99455';
      g.beginPath(); g.ellipse((i % 5) - 2, 5 + (i % 3) - 1, r, r * 0.55, (i % 7 - 3) * 0.08, a, a + 1.7); g.stroke();
    }
    if (have) { g.fillStyle = 'rgba(255,230,170,' + (0.55 + 0.35 * Math.sin(t * 5)) + ')'; ellipse(g, 0, -14, 2.5, 2.5); g.fill(); }
    g.restore();
  }

  function crystal(g, x, y, lit, glow, t) {
    var a = Math.max(lit * 0.9, glow);
    if (a < 0.02) return;
    g.save(); g.translate(x, y);
    if (glow > 0.05) {
      var gr = g.createRadialGradient(0, 0, 4, 0, 0, 52);
      gr.addColorStop(0, 'rgba(255,200,90,' + glow * 0.45 + ')'); gr.addColorStop(1, 'rgba(255,200,90,0)');
      g.fillStyle = gr; ellipse(g, 0, 0, 52, 52); g.fill();
    }
    g.globalAlpha = Math.min(1, a);
    g.lineJoin = 'round'; g.lineWidth = 1.6;
    [[0, 0, 1], [-11, 6, 0.6], [11, 7, 0.55]].forEach(function (s) {
      g.save(); g.translate(s[0], s[1]); g.scale(s[2], s[2]);
      g.fillStyle = glow > 0.1 ? '#f2b64a' : '#5a6fa8'; g.strokeStyle = glow > 0.1 ? '#fff0c0' : '#c4d6ff';
      g.beginPath(); g.moveTo(0, -19); g.lineTo(9, -8); g.lineTo(8, 11); g.lineTo(0, 17); g.lineTo(-8, 11); g.lineTo(-9, -8); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0, -19); g.lineTo(0, 17); g.moveTo(-9, -8); g.lineTo(0, -4); g.lineTo(9, -8); g.stroke();
      g.restore();
    });
    g.restore();
  }

  function word(g, text, x, y, colour) {
    g.font = 'italic bold 20px Georgia'; g.textAlign = 'center';
    var half = g.measureText(text).width / 2 + 8;
    x = Math.max(half, Math.min(1280 - half, x));
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,8,.85)'; g.lineJoin = 'round';
    g.strokeText(text, x, y);
    g.fillStyle = colour; g.fillText(text, x, y);
  }

  Renderer.prototype.drawWorld = function (world, anim) {
    var g = this.fx, t = world.time, i, p = world.player;
    g.clearRect(0, 0, 1280, 800);
    if (world.nest) nest(g, world.nest.x * S, world.nest.y * S, t, false);
    // things brought home lie on the floor, so whoever stands on one is drawn over it
    (anim.keepsakes || []).forEach(function (k) { keepsake(g, k.item, k.x * S, k.y * S, 1.1); });

    // crystal door: a lattice that sound can find
    if (world.doorTiles.length) {
      var open = world.doorOpen;
      world.doorTiles.forEach(function (d) {
        var cx = d[0] * 10 + 5, cy = d[1] * 10 + 5;
        var a = this.lightAround(cx, cy, 7);
        if (open) a *= 0.25;
        var rung = world.crystals.filter(function (c) { return world.time - c.rung < 7; }).length / (world.crystals.length || 1);
        a = Math.max(a, open ? 0 : rung * 0.8);
        if (a < 0.02) return;
        g.save(); g.translate(cx * S, cy * S); g.globalAlpha = a; g.strokeStyle = '#ffd27a'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-20, 0); g.lineTo(0, -20); g.lineTo(20, 0); g.lineTo(0, 20); g.closePath();
        if (!open) { g.moveTo(-10, 0); g.lineTo(0, -10); g.lineTo(10, 0); g.lineTo(0, 10); g.closePath(); }
        g.stroke(); g.restore();
      }, this);
    }

    // thin walls show their cracks when sound finds them
    for (var ty = 0; ty < 20; ty++) for (var tx = 0; tx < 32; tx++) {
      if (world.tiles[ty][tx] !== 'T') continue;
      var wx = tx * 10 + 5, wy = ty * 10 + 5, a = this.lightAround(wx, wy, 7);
      if (a < 0.03) continue;
      g.save(); g.translate(wx * S, wy * S); g.globalAlpha = Math.min(1, a * 1.3); g.strokeStyle = '#ffdca8'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-6, -20); g.lineTo(3, -8); g.lineTo(-4, 3); g.lineTo(6, 20); g.moveTo(3, -8); g.lineTo(12, -4); g.moveTo(-4, 3); g.lineTo(-13, 9); g.stroke();
      g.restore();
    }

    // falling water: streaks you can always just make out
    world.falls.forEach(function (w) {
      var x = w.x * S, y = w.y * S, k;
      g.save(); g.strokeStyle = '#9fd0ff'; g.lineWidth = 2; g.globalAlpha = 0.18 + 0.5 * this.lightAround(w.x, w.y, 7);
      for (k = 0; k < 5; k++) {
        var fx = x - 16 + k * 8, fy = y - 20 + ((t * 70 + k * 17 + x * 0.3 + y * 0.7) % 40);
        g.beginPath(); g.moveTo(fx, fy - 7); g.lineTo(fx, fy + 3); g.stroke();
      }
      g.restore();
    }, this);

    for (i = 0; i < world.crystals.length; i++) {
      var c = world.crystals[i];
      crystal(g, c.x * S, c.y * S, this.lightAround(c.x, c.y, 7), c.glow, t);
    }

    var it = world.item;
    if (it) {
      // once sound has found the keepsake it glints for a while, so it cannot be overlooked
      var tw = it.cool > 0 ? it.cool / 2.2 : 0;
      var li = Math.max(this.light(it.x, it.y), tw * 0.7);
      if (li > 0.02) {
        var bob = Math.sin(t * 3) * 3;
        if (tw > 0) {
          g.save(); g.globalAlpha = tw; g.strokeStyle = '#ffe2a0'; g.lineWidth = 2;
          ellipse(g, it.x * S, it.y * S, 14 + (1 - tw) * 34, 14 + (1 - tw) * 34); g.stroke(); g.restore();
        }
        g.save(); g.globalAlpha = Math.min(1, li * 1.5);
        var gr = g.createRadialGradient(it.x * S, it.y * S, 2, it.x * S, it.y * S, 30);
        gr.addColorStop(0, 'rgba(255,215,130,0.55)'); gr.addColorStop(1, 'rgba(255,215,130,0)');
        g.fillStyle = gr; ellipse(g, it.x * S, it.y * S, 30, 30); g.fill();
        keepsake(g, world.def.item, it.x * S, it.y * S + bob, 1.1);
        g.restore();
      }
    }

    // once you are carrying something, say plainly where it goes
    if (world.carrying && world.nest) {
      var nx = world.nest.x * S, ny = world.nest.y * S, pulse = (t * 0.8) % 1;
      g.save(); g.strokeStyle = '#ffc878'; g.lineWidth = 2; g.globalAlpha = (1 - pulse) * 0.85;
      ellipse(g, nx, ny, 20 + pulse * 30, 20 + pulse * 30); g.stroke();
      if (Math.hypot(p.x - world.nest.x, p.y - world.nest.y) > 14) {
        g.globalAlpha = 0.95; word(g, 'home', nx, ny - 30, '#ffd9a0');
      }
      g.restore();
    }

    // hunters: echoes, plus eyes in the dark for those chasing you
    for (i = 0; i < world.hunters.length; i++) {
      var h = world.hunters[i];
      var now = Math.max(this.light(h.x, h.y), world.state === 'caught' && world.caughtBy === h ? 1 : 0);
      var dp = Math.hypot(p.x - h.x, p.y - h.y);
      if (h.echo) {
        var age = t - h.echo.t, ea = h.echo.strength * Math.max(0, 1 - age / 2.6);
        if (ea > 0.02 && now < 0.3) hunter(g, h.kind, h.echo.x * S, h.echo.y * S, h.echo.face, h.echo.state, h.echo.t, ea * 0.8, false);
      }
      var vis = Math.max(now, dp < 16 ? (1 - dp / 16) : 0);
      if (vis > 0.04) hunter(g, h.kind, h.x * S, h.y * S, h.face, h.state, t, Math.min(1, vis * 1.6), true);
      var angry = h.state === 'hunt' || h.state === 'wake' || h.state === 'search';
      if (angry && vis < 0.5 && dp < 110) {
        g.save(); g.fillStyle = '#ff3a2e'; g.shadowColor = '#ff3a2e'; g.shadowBlur = 8;
        g.globalAlpha = Math.max(0.15, 1 - dp / 110);
        ellipse(g, h.x * S - 5, h.y * S - 4, 2, 2); g.fill();
        ellipse(g, h.x * S + 5, h.y * S - 4, 2, 2); g.fill();
        g.restore();
      }
      if (h.stir > 0) {
        var sa = Math.min(1, h.stir);
        if (vis < 0.4) hunter(g, h.kind, h.x * S, h.y * S, h.face, h.state, t, sa * 0.45, false);
        g.save(); g.globalAlpha = sa; g.fillStyle = '#ffd2a0'; g.font = 'bold 22px Georgia'; g.textAlign = 'center';
        g.fillText('…', h.x * S + Math.sin(t * 30) * sa, h.y * S - 26); g.restore();
      }
      if (h.state === 'sleep' && vis > 0.1) {
        g.save(); g.globalAlpha = vis * 0.8; g.fillStyle = '#cfc2ff'; g.font = '14px Georgia';
        var z = (t * 0.6) % 1;
        g.fillText('z', h.x * S + 14 + z * 10, h.y * S - 14 - z * 18);
        g.restore();
      }
    }

    for (i = 0; i < world.pebbles.length; i++) {
      var b = world.pebbles[i], k = Math.min(1, b.t / b.fly);
      var bx = (b.sx + (b.x - b.sx) * k) * S, by = (b.sy + (b.y - b.sy) * k) * S - Math.sin(k * Math.PI) * 34;
      g.save(); g.fillStyle = '#a8ffc6'; g.shadowColor = '#7dffb0'; g.shadowBlur = 12;
      g.globalAlpha = k < 1 ? 1 : Math.max(0, 1 - (b.t - b.fly) / 3);
      ellipse(g, bx, by, 4.5, 4); g.fill(); g.restore();
    }

    var f = world.friend;
    if (f) {
      var fa = f.following ? 0.95 : Math.max(this.light(f.x, f.y), Math.hypot(p.x - f.x, p.y - f.y) < 16 ? 0.5 : 0);
      if (fa > 0.03) hushling(g, f.x * S, f.y * S, { time: t + 1.3, scale: 0.72, alpha: Math.min(1, fa * 1.4), face: f.face, fur: '#ffd9a0', glow: 'rgba(255,205,130,0.35)', moving: f.following && p.moving });
    }

    if (world.carrying && !f) keepsake(g, world.carried || world.def.item, p.x * S - p.face * 16, p.y * S - 30 + Math.sin(t * 4) * 3, 0.85);

    hushling(g, p.x * S, p.y * S, { time: t, moving: p.moving, face: p.face, sneaking: p.sneaking, perk: anim.perk, scale: 0.98 });

    // charge ring while you draw breath
    if (anim.charge !== null) {
      var ch = anim.charge;
      g.save(); g.strokeStyle = ch > 0.75 ? '#ffc9a0' : '#bfe4ff'; g.lineWidth = 3; g.globalAlpha = 0.9;
      g.beginPath(); g.arc(p.x * S, p.y * S, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.04, ch)); g.stroke();
      g.globalAlpha = 0.25; ellipse(g, p.x * S, p.y * S, 27, 27); g.lineWidth = 1; g.stroke();
      g.globalAlpha = 1;
      word(g, ch < 0.25 ? 'whisper' : ch < 0.75 ? 'call' : 'SHOUT', p.x * S, p.y * S + (p.y < 30 ? 50 : -38), ch > 0.75 ? '#ffc9a0' : '#bfe4ff');
      g.restore();
    } else if (anim.prompt) {
      g.save(); g.globalAlpha = 0.7 + 0.3 * Math.sin(t * 4);
      word(g, anim.prompt, p.x * S, p.y * S - 40, '#ffe2ad');
      g.restore();
    }
    if (anim.aim) {
      var ax = anim.aim.x * S, ay = anim.aim.y * S;
      g.save(); g.strokeStyle = g.fillStyle = 'rgba(150,255,190,0.7)'; g.lineWidth = 1.5;
      ellipse(g, ax, ay, 9, 9); g.stroke(); ellipse(g, ax, ay, 2, 2); g.fill(); g.restore();
    }
  };

  root.Renderer = Renderer;
  root.Sprites = { hushling: hushling, keepsake: keepsake, nest: nest, hunter: hunter };
})(this);
