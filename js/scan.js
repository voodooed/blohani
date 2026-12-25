/* ============================================================
   LiDAR@IITK — IIT Kanpur
   scan.js — the two live laser scans on the home page

   You do NOT need to edit this file to update the website.
   The points are made here in the browser and drawn by the graphics
   chip (WebGL 2). Where a computer cannot do that, the pictures in
   css/img stay in place.

   What is in here:
     1. Making the points
     2. Colours
     3. Drawing points
     4. The camera
     5. The valley (top of the page): turn it, steer the drone, scan it yourself
     6. The street (second dark section): a car with a laser scanner

   Where things stand in the valley is written in scan-campus.js, which is
   made by scan-pictures-source/make_points.py.
   ============================================================ */

(function () {
  'use strict';

  var G = window.GeoLab;
  var VERSION = (/\?.*$/.exec((document.currentScript || {}).src || '') || [''])[0];
  var CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var PHONE = window.matchMedia('(max-width: 860px)');
  var TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, sqrt = Math.sqrt, abs = Math.abs;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = sqrt(dot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; }

  /* ============================================================
     1. MAKING THE POINTS
     A scene is a list of shapes. Every shape knows how many points it gets
     and makes them one at a time, where a laser pulse might hit it.
     Kinds: 0 ground, 1 field, 2 vegetation, 3 building, 4 water, 5 road,
            6 road marking, 7 power line, 8 vehicle, 9 bridge
     ============================================================ */

  /* Random numbers from 0 to 1, the same ones at every visit */
  function dice(seed) {
    var last = new Int32Array([seed]);
    return function () {
      var a = last[0] = last[0] + 0x6D2B79F5, t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  /* Small random errors, with a normal distribution */
  var ERRORS = new Float32Array(8192), AROUND = new Float32Array(8192), drawn = 0;
  (function () { var R = dice(3), a; for (var i = 0; i < 8192; i++) ERRORS[i] = sqrt(-2 * Math.log(1 - R())) * cos(TAU * R()); for (i = 0; i < 8192; i += 2) { a = R() * TAU; AROUND[i] = cos(a); AROUND[i + 1] = sin(a); } })();
  function N(size) { drawn = drawn + 1 & 8191; return ERRORS[drawn] * size; }

  /* The points are made in four rounds, so that a slow computer can draw fewer of them */
  var ROUNDS = [0.25, 0.15, 0.2, 0.4];

  /* box: smallest x, y, z and the size in x, y, z (metres); ground(x, y): height of the ground */
  function Scene(box, ground) {
    var R = dice(7), shapes = [], total = 0, max = 0, n = 0, round = 0, shape = 0, left = -1, words, bytes;
    var fx = 65535 / box[3], fy = 65535 / box[4], fz = 65535 / box[5];

    var s = {
      box: box, ground: ground, n: 0, rounds: [], random: R,
      add: function (count, make) { if (count > 0) { shapes.push(count, make); total += count; } },
      /* A point, "up" metres above the ground, which is "base" high there. It takes twelve bytes: x, y, z, height above
         the ground in cm; then kind, strength of the return and a random number.
         Points lie on the lines of the scanner (s.lines), unless they are loose. */
      put: function (x, y, base, up, kind, strength, loose) {
        if (s.lines && !loose) y = s.lines(x, y, kind);
        var a = (x - box[0]) * fx, b = (y - box[1]) * fy, i = 6 * n;
        if (n >= max || a < 0 || b < 0 || a > 65535 || b > 65535) return;
        words[i] = a; words[i + 1] = b; words[i + 2] = clamp((base + up - box[2]) * fz, 0, 65535); words[i + 3] = up < 0 ? 0 : up * 100;
        i *= 2; bytes[i + 8] = kind; bytes[i + 9] = clamp(strength, 0, 1) * 255; bytes[i + 10] = R() * 255; n++;
      },
      /* Makes points for so many milliseconds. True when there are no more to come. */
      make: function (ms) {
        var end = performance.now() + ms, m, one, many = 0;
        if (!words) { s.max = max = Math.ceil(total * 1.01) + 300; words = s.words = new Uint16Array(6 * max); bytes = s.bytes = new Uint8Array(words.buffer); }
        while (round < ROUNDS.length) {
          if (left < 0) left = shapes[shape] * ROUNDS[round] + R() | 0;
          one = shapes[shape + 1]; m = Math.min(left, 3000); left -= m; many += m;
          while (m--) one();
          if (!left) { left = -1; shape += 2; if (shape === shapes.length) { shape = 0; round++; s.rounds.push(n); } }
          if (many > 2000) { many = 0; if (performance.now() > end) break; }
        }
        s.n = n;
        return round === ROUNDS.length;
      },
      x: function (i) { return box[0] + words[6 * i] / fx; },
      y: function (i) { return box[1] + words[6 * i + 1] / fy; },
      z: function (i) { return box[2] + words[6 * i + 2] / fz; },
      high: function (i) { return words[6 * i + 3] / 100; },
      kind: function (i) { return bytes[12 * i + 8]; },
      strength: function (i) { return bytes[12 * i + 9] / 255; },

      /* ---- Shapes. k = points per metre along a line, so k * k on a square metre ---- */
      line: function (a, b, count, kind, strength, spread, sag) {
        s.add(count, function () {
          var t = R(), x = a[0] + (b[0] - a[0]) * t + N(spread), y = a[1] + (b[1] - a[1]) * t + N(spread), base = ground(x, y);
          s.put(x, y, base, a[2] + (b[2] - a[2]) * t - 4 * (sag || 0) * t * (1 - t) + N(spread) - base, kind, strength + N(0.04));
        });
      },
      /* A house from z0 to z1 above the ground (base): roof, walls (floors: with storeys and windows, which send nothing
         back) and a rail around the roof */
      block: function (x, y, base, w, d, turn, z0, z1, kind, strength, k, floors, rail) {
        var c = cos(turn), q = sin(turn), h = z1 - z0, storey = h / Math.max(1, Math.round(h / 3.4));
        function at(a, b, z, i) { s.put(x + a * c - b * q, y + a * q + b * c, base, z, kind, i); }
        s.add(w * d * k * k, function () { at((R() - 0.5) * w, (R() - 0.5) * d, z1 + N(0.03), strength + N(0.04)); });
        [[w, d], [d, w]].forEach(function (e, across) {
          function wall(t, z, i) { var o = R() < 0.5 ? -e[1] / 2 : e[1] / 2; if (across) at(o, t, z, i); else at(t, o, z, i); }
          s.add(e[0] * h * k * k, function () {
            var t = (R() - 0.5) * e[0], z = R() * h;
            if (floors) { if (R() < 0.62) z = clamp(Math.round(z / storey) * storey + N(0.12), 0, h); else if ((t + e[0]) % 3.2 < 1.7) return; }
            wall(t, z0 + z, strength * 0.8 + N(0.06));
          });
          if (rail) s.add(12 * e[0] * k, function () { wall((R() - 0.5) * e[0], z1 + R() * 0.95, strength + 0.15 + N(0.05)); });
        });
      },
      /* A tree of height H with a crown of radius W: a conifer, or clumps of leaves around branches and a trunk */
      tree: function (x, y, z, H, W, conifer, k) {
        var q = dice(shapes.length * 977 + 5), tone = 0.5 + 0.22 * q(), phase = q() * 3, m = 11 + W * 3.2 | 0, C = new Float32Array(4 * m), count = 1.9 * k * k * Math.PI * W * W;
        if (conifer) {
          s.add(Math.max(9, 1.7 * count), function () {
            var t = R(), i = 8190 * R() & 8190, r; t *= 1.35 - 0.35 * t; r = t * H * 0.366 + phase; r = 4 * abs(r - Math.floor(r) - 0.5) - 1;       // branches in rings
            r = W * (1 - t) * (1 + 0.14 * t) * (0.98 - 0.36 * r * r) * (0.72 + 0.3 * R());
            s.put(x + r * AROUND[i], y + r * AROUND[i + 1], z, (0.1 + 0.9 * t) * H - 0.18 * r, 2, tone * 0.9 + N(0.07));
          });
          return;
        }
        for (var i = 0; i < m; i++) { var a = q() * TAU, u = -0.72 + 1.72 * q(), f = 0.48 + 0.32 * q(), e = sqrt(1 - u * u); C.set([f * W * e * cos(a), f * W * e * sin(a), H * (0.6 + 0.4 * f * u), (0.25 + 0.19 * q()) * W], 4 * i); }
        s.add(Math.max(9, 1.25 * count), function () {
          var b = 4 * (R() * m | 0), u = 2 * R() - 1, i = 8190 * R() & 8190, r = C[b + 3] * (0.72 + 0.32 * R()), e = r * sqrt(1 - u * u);
          if (u < -0.2 && R() > 0.36) return;
          s.put(x + C[b] + e * AROUND[i], y + C[b + 1] + e * AROUND[i + 1], z, Math.max(0.6, C[b + 2] + r * u * 0.84), 2, tone + 0.12 * u + N(0.07));
        });
        s.add(Math.max(6, 2 * k * H), function () { var b = 4 * (R() * m | 0), t = R(); s.put(x + C[b] * t + N(0.05), y + C[b + 1] * t + N(0.05), z, H * 0.28 + (C[b + 2] - H * 0.28) * t, 2, 0.3 + N(0.05)); });
        s.add(Math.max(5, 1.6 * k * H), function () { var a = R() * TAU, r = 0.016 * H + 0.07; s.put(x + r * cos(a), y + r * sin(a), z, R() * H * 0.42, 2, 0.3 + N(0.05)); });
      }
    };
    return s;
  }

  /* Makes the first round of points, a little at a time so that the page stays quick */
  function begin(scene) {
    return new Promise(function (ok) {
      (function more() { scene.make(9); if (scene.rounds.length) ok(scene); else setTimeout(more, 3); })();
    });
  }

  /* ============================================================
     2. COLOURS (the same as in the pictures and in the key below the scan)
     ============================================================ */
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }); }
  var HEIGHT = [[0, '#1D4E7E'], [0.1, '#2A77A8'], [0.24, '#3FB4D2'], [0.4, '#8FE3DC'], [0.55, '#E9EDB6'], [0.72, '#F4B45C'], [0.88, '#E0743A'], [1, '#C24E2C']];
  var STRENGTH = [[0, '#122A40'], [0.2, '#28506F'], [0.45, '#5E93B4'], [0.7, '#B4D8E6'], [1, '#FFFFFF']];
  var KINDS = ['#A98762', '#B79A6E', '#5DBB7A', '#EC7A4B', '#3C86C4', '#8C9BA8', '#FFFFFF', '#FFD45E', '#F5F1E6', '#B9C4CC'];
  var NIGHT = [14 / 255, 29 / 255, 47 / 255];

  /* One picture of 256 x 3 dots for the graphics chip: heights, strengths, kinds */
  function palette() {
    var out = new Uint8Array(4 * 256 * 3).fill(255);
    [HEIGHT, STRENGTH].forEach(function (stops, row) {
      for (var i = 0, k = 0; i < 256; i++) {
        while (k < stops.length - 2 && i / 255 > stops[k + 1][0]) k++;
        var a = rgb(stops[k][1]), b = rgb(stops[k + 1][1]), t = clamp((i / 255 - stops[k][0]) / (stops[k + 1][0] - stops[k][0]), 0, 1);
        for (var c = 0; c < 3; c++) out[4 * (256 * row + i) + c] = a[c] + (b[c] - a[c]) * t;
      }
    });
    KINDS.forEach(function (hex, i) { out.set(rgb(hex), 4 * (512 + i)); });
    return out;
  }

  /* ============================================================
     3. DRAWING POINTS
     First all points with their distance, then one pass over the picture that
     darkens the edges behind things ("eye-dome lighting") and adds haze and glow.
     ============================================================ */
  var POINT_HEAD = 'layout(location=0) in vec4 aPos;layout(location=1) in vec4 aInfo;' +
    'uniform mat4 uCam;uniform vec3 uDot,uFrom,uSize;uniform sampler2D uPalette;uniform float uTop;flat out vec3 vCol;' +
    '\n#define HIGH (aPos.w*655.35)\n#define RANDOM aInfo.z\n#define KIND int(aInfo.x*255.+.5)\n' +
    'vec3 place(){return uFrom+uSize*aPos.xyz;}' +
    'vec3 paint(int view,float ground){float s=aInfo.y,h=clamp(HIGH/uTop,0.,1.15);int k=KIND;' +
    'if(view==2)return texelFetch(uPalette,ivec2(k,2),0).rgb*(.66+.6*s);if(view==1)return textureLod(uPalette,vec2(s*.996+.002,.5),0.).rgb;' +
    'float t=k==4?0.:k==7?.42+.55*h:.05+.5*clamp((ground+6.)/92.,0.,1.)+.86*pow(h,.74);return textureLod(uPalette,vec2(min(t,1.)*.996+.002,.1667),0.).rgb*(.8+.4*s);}' +
    'void put(vec3 p,vec3 c,float metres){gl_Position=uCam*vec4(p,1.);gl_PointSize=clamp(uDot.x*metres/gl_Position.w,uDot.y,uDot.z);vCol=c;}' +
    'void none(){gl_Position=vec4(0.,0.,9.,1.);gl_PointSize=1.;vCol=vec3(0.);}';
  var POINT_COLOUR = 'flat in vec3 vCol;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;if(dot(q,q)>1.25)discard;o=vec4(vCol,1.);}';
  var WHOLE = 'out vec2 vUv;void main(){vec2 p=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);vUv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var SHADE = 'uniform sampler2D uCol;uniform highp sampler2D uDep;uniform vec2 uPix,uNear,uFog;uniform vec3 uBack;uniform float uEdge,uGlow;in vec2 vUv;out vec4 o;' +
    'float far(vec2 q){float z=textureLod(uDep,q,0.).r;return z>=1.?1e9:uNear.y/(uNear.x-z*2.+1.);}' +
    'void main(){float d=far(vUv);vec2 at=vUv;' +
    'if(d>1e8){float b=d;int n=0;for(int i=0;i<4;i++){vec2 a=vUv+uPix*vec2(i%2*2-1,i/2*2-1);float e=far(a);if(e<1e8)n++;if(e<b){b=e;at=a;}}if(n>2)d=b;}' +   // close pinholes
    'vec3 c=uBack;if(d<1e8){float l=log2(d),s=0.;for(int i=0;i<16;i++){float t=float(i)*.7853982+(i>7?.39:0.);vec2 r=uPix*(i>7?4.5:1.8)*vec2(cos(t),sin(t));s+=clamp(l-log2(far(vUv+r)),0.,.05);}' +
    'float haze=pow(clamp((d-uFog.x)/(uFog.y-uFog.x),0.,1.),.8)*.86;c=mix(textureLod(uCol,at,0.).rgb*exp(-uEdge*s),uBack,haze);}' +
    'c+=uGlow*(textureLod(uCol,vUv,3.5).rgb*.55+textureLod(uCol,vUv,5.5).rgb*.6);o=vec4(c,1.);}';
  var SPARK = 'layout(location=0) in vec4 aPos;layout(location=1) in vec4 aCol;uniform mat4 uCam;uniform float uPx;out vec4 vCol;' +
    'void main(){gl_Position=uCam*vec4(aPos.xyz,1.);gl_PointSize=aPos.w*uPx;vCol=aCol;}';
  var SPARK_COLOUR = 'in vec4 vCol;out vec4 o;void main(){float r=length(gl_PointCoord*2.-1.);o=vec4(vCol.rgb*vCol.a*smoothstep(1.,.25,r),1.);}';

  function Stage(canvas, pointShader) {
    var gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('No fast WebGL 2 here');
    var w = 0, h = 0, frame, colour, depth, empty = gl.createVertexArray(), sparkArray, sparkData, list = new Float32Array(8 * 1500), lights = 0;

    function program(vertex, fragment) {
      var p = gl.createProgram(), u = {};
      [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(function (x) {
        var s = gl.createShader(x[0]);
        gl.shaderSource(s, '#version 300 es\nprecision highp float;' + x[1]); gl.compileShader(s); gl.attachShader(p, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
      for (var i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { var name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
      return { p: p, u: u };
    }
    var points = program(POINT_HEAD + pointShader, POINT_COLOUR), shade = program(WHOLE, SHADE), spark = program(SPARK, SPARK_COLOUR), u = points.u;

    function texture(levels, format, x, y) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, format, x, y); return t; }
    function filter(small, large) {
      [[gl.TEXTURE_MIN_FILTER, small], [gl.TEXTURE_MAG_FILTER, large], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x[0], x[1]); });
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    var s = {
      gl: gl, u: u,
      size: function (nw, nh) {
        if (nw === w && nh === h) return;
        w = canvas.width = nw; h = canvas.height = nh;
        [colour, depth].forEach(function (t) { if (t) gl.deleteTexture(t); }); if (frame) gl.deleteFramebuffer(frame);
        gl.activeTexture(gl.TEXTURE0);
        colour = texture(Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h); filter(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
        depth = texture(1, gl.DEPTH_COMPONENT24, w, h); filter(gl.NEAREST, gl.NEAREST);
        frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      },
      /* A picture that the point shader reads, kept in its own place (2, 3, ...) */
      map: function (place, format, x, y) {
        gl.activeTexture(gl.TEXTURE0 + place);
        var t = texture(1, format === gl.RG ? gl.RG8 : gl.RGBA8, x, y); filter(gl.LINEAR, gl.LINEAR); gl.activeTexture(gl.TEXTURE0);
        return function (data) { gl.activeTexture(gl.TEXTURE0 + place); gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x, y, format, gl.UNSIGNED_BYTE, data); gl.activeTexture(gl.TEXTURE0); };
      },
      /* A scene on the graphics chip; "more" sends the points that were made since the last time */
      cloud: function (scene) {
        var a = { scene: scene, n: 0, array: gl.createVertexArray() }, b = gl.createBuffer();
        gl.bindVertexArray(a.array); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, scene.bytes.byteLength, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.UNSIGNED_SHORT, true, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 12, 8);
        a.more = function () { if (scene.n > a.n) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 12 * a.n, scene.bytes, 12 * a.n, 12 * (scene.n - a.n)); a.n = scene.n; } };
        a.more();
        return a;
      },
      begin: function (cam, min, max, top) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(points.p); gl.uniformMatrix4fv(u.uCam, false, cam.m); gl.uniform3f(u.uDot, cam.focal * w, min, max); gl.uniform1i(u.uPalette, 3); gl.uniform1f(u.uTop, top);
      },
      draw: function (a, n) {
        var b = a.scene.box;
        gl.uniform3f(u.uFrom, b[0], b[1], b[2]); gl.uniform3f(u.uSize, b[3], b[4], b[5]); gl.bindVertexArray(a.array); gl.drawArrays(gl.POINTS, 0, Math.min(n || a.n, a.n));
      },
      /* A light on top of the picture; all of them are drawn by "end" */
      light: function (x, y, z, size, r, g, b, strength) { if (lights < 1500) list.set([x, y, z, size, r, g, b, strength], 8 * lights++); },
      end: function (cam, o) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depth); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, colour); gl.generateMipmap(gl.TEXTURE_2D);
        gl.useProgram(shade.p); gl.bindVertexArray(empty);
        gl.uniform1i(shade.u.uCol, 0); gl.uniform1i(shade.u.uDep, 1); gl.uniform2f(shade.u.uPix, o.ratio / w, o.ratio / h); gl.uniform2f(shade.u.uNear, cam.za, -cam.zb); gl.uniform2fv(shade.u.uFog, o.fog);
        gl.uniform3fv(shade.u.uBack, NIGHT); gl.uniform1f(shade.u.uEdge, o.edge); gl.uniform1f(shade.u.uGlow, o.glow);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (!lights) return;
        if (!sparkArray) {
          sparkArray = gl.createVertexArray(); sparkData = gl.createBuffer(); gl.bindVertexArray(sparkArray); gl.bindBuffer(gl.ARRAY_BUFFER, sparkData); gl.bufferData(gl.ARRAY_BUFFER, list.byteLength, gl.DYNAMIC_DRAW);
          [0, 1].forEach(function (k) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, 16 * k); });
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, sparkData); gl.bufferSubData(gl.ARRAY_BUFFER, 0, list, 0, 8 * lights);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(spark.p); gl.uniformMatrix4fv(spark.u.uCam, false, cam.m); gl.uniform1f(spark.u.uPx, o.ratio);
        gl.bindVertexArray(sparkArray); gl.drawArrays(gl.POINTS, 0, lights); lights = 0;
      }
    };
    s.map(3, gl.RGBA, 256, 3)(palette());
    return s;
  }

  /* ============================================================
     4. THE CAMERA
     ref = the picture that the live scan replaces: w and h in pixels, field of view;
     px, py = where it is anchored when it is cropped (object-position in style.css);
     cx, cy = the point in the picture at which the camera looks (the middle if left out)
     ============================================================ */
  function camera(pos, look, ref, w, h) {
    var f = unit(look), r = unit(cross(f, [0, 0, 1])), u = cross(r, f), F = ref.w / 2 / Math.tan(ref.fov * Math.PI / 360), k = Math.max(w / ref.w, h / ref.h);
    var kx = 2 * k * F / w, ky = 2 * k * F / h, ox = 2 * ((w - ref.w * k) * ref.px + k * ref.w * (ref.cx || 0.5)) / w - 1, oy = 1 - 2 * ((h - ref.h * k) * ref.py + k * ref.h * (ref.cy || 0.5)) / h;
    var near = ref.near, far = ref.far, A = (far + near) / (far - near), B = -2 * far * near / (far - near), m = new Float32Array(16), R = dot(r, pos), U = dot(u, pos), D = dot(f, pos);
    for (var c = 0; c < 3; c++) { m[4 * c] = kx * r[c] + ox * f[c]; m[4 * c + 1] = ky * u[c] + oy * f[c]; m[4 * c + 2] = A * f[c]; m[4 * c + 3] = f[c]; }
    m[12] = -kx * R - ox * D; m[13] = -ky * U - oy * D; m[14] = -A * D + B; m[15] = -D;
    return {
      m: m, pos: pos, za: A, zb: B, focal: kx / 2,
      /* A place in the scene -> pixels from the top left corner, and its distance */
      see: function (x, y, z) { var d = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / d) * w / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / d) * h / 2, d]; },
      /* A pixel -> the direction in which it looks */
      ray: function (x, y) { var a = (2 * x / w - 1 - ox) / kx, b = (1 - 2 * y / h - oy) / ky; return unit([f[0] + a * r[0] + b * u[0], f[1] + a * r[1] + b * u[1], f[2] + a * r[2] + b * u[2]]); }
    };
  }

  /* Runs "step" for every picture while the element is on the screen. If the computer cannot
     keep up, the quality goes down in steps; later it tries the better one again. */
  var QUALITY = [[1.5, 1], [1.5, 0.6], [1.25, 0.4], [1, 0.4], [0.75, 0.25]];       // sharpness, and the share of the points that is drawn
  function player(el, step) {
    var on = false, asked = 0, last = 0, mean = 0.016, quick = 0, wait = 4, p = { level: 0, busy: true };      // busy: points are still being made
    function tick(now) {
      asked = 0;
      if (!on || document.hidden) return;
      var dt = last ? (now - last) / 1000 : 0.016;
      last = now;
      if (!p.busy && dt < 0.25) {
        mean = mean * 0.96 + dt * 0.04; quick = mean < 0.0185 ? quick + dt : 0;
        if (mean > 0.024 && p.level < 4) { p.level++; mean = 0.016; quick = 0; wait *= 2; }
        else if (quick > wait && p.level) { p.level--; quick = 0; }
      }
      if (step(Math.min(dt, 0.05), now / 1000) !== false) p.wake(); else last = 0;
    }
    p.wake = function () { if (!asked && on) asked = requestAnimationFrame(tick); };
    /* Sharpness for this screen, and how many of the points */
    p.sharp = function () { return QUALITY[p.level][0] * (window.devicePixelRatio >= 1.8 ? 1.25 : 1); };
    p.share = function (scene) { return Math.min(QUALITY[p.level][1], scene.n / scene.max); };
    new IntersectionObserver(function (seen) { on = seen[seen.length - 1].isIntersecting; last = 0; p.wake(); }).observe(el);
    document.addEventListener('visibilitychange', function () { last = 0; p.wake(); });
    window.addEventListener('resize', function () { p.wake(); });
    return p;
  }

  /* ============================================================
     5. THE VALLEY
     ============================================================ */
  var LARGE = { amount: 0.27, w: 1920, h: 1040, fov: 52, px: 1, py: 0.82, near: 4, far: 1600, pos: [75, -120, 62], at: [105, 215, 26] };      // as css/img/hero-class.webp
  var SMALL = { amount: 0.55, w: 900, h: 720, fov: 40, px: 1, py: 0.82, near: 4, far: 1600, pos: [120, -75, 56], at: [150, 205, 12] };       // as css/img/hero-class-small.webp
  var AREA = { x: -64, y: 14, w: 340, h: 278, nx: 128, ny: 104 };    // the part that the drone surveys
  var PIVOT = [106, 152, 8];

  var arrived;
  G.scanData = function (data) { arrived(data); };
  function load(name) {
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      arrived = ok; s.src = 'js/' + name + VERSION; s.onerror = no;
      document.head.append(s);
    });
  }
  function numbers(text, Type) {
    var bin = atob(text), raw = new Uint8Array(bin.length);
    for (var i = 0; i < raw.length; i++) raw[i] = bin.charCodeAt(i);
    return new Type(raw.buffer);
  }

  /* The valley as a list of shapes. ref: the first view, which decides where many points are
     needed; amount: points for each dot of that picture. */
  function valley(d, ref, amount) {
    var q = d.ground, W = (q.w - 1) * q.step, H = (q.h - 1) * q.step, hills = numbers(q.z, Int16Array), i, j, x, y, z, k;
    function river(y) { return 6 + 46 * sin(y / 82 + 0.35) + 0.06 * y; }
    function bank(y) { return 10.5 + 2.5 * sin(y / 37); }                 // half the width of the river
    function road(x) { return 126 + 13 * sin(x / 120 + 0.4); }
    function lane(y) { return 118 + 10 * sin(y / 60); }
    function read(a, w, h, u, v) {
      u = clamp(u, 0, w - 1.001); v = clamp(v, 0, h - 1.001);
      var i = u | 0, j = v | 0, k = j * w + i; u -= i; v -= j;
      return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v;
    }

    /* Height of the ground every 2.5 m: the hills, with the river bed and the road put in */
    var gw = W / 2.5 + 1 | 0, gh = H / 2.5 + 1 | 0, high = new Float32Array(gw * gh);
    var roads = []; for (i = 0; i < gw; i++) roads.push(road(q.x + 2.5 * i));
    for (j = 0; j < gh; j++) {
      y = q.y + 2.5 * j; var middle = river(y), half = bank(y);
      for (i = 0; i < gw; i++) {
        k = (q.x + 2.5 * i - middle) / half; k *= k; z = read(hills, q.w, q.h, 2.5 * i / q.step, 2.5 * j / q.step) / 100;
        if (k < 40) z = z * (1 - Math.exp(-k / 6.76)) - 5.2 * Math.exp(-k * k / 1.939);
        k = (y - roads[i]) / 11; k *= k; if (k < 16) { k = Math.exp(-k); z = z * (1 - k) + 1.4 * k; }
        high[j * gw + i] = z;
      }
    }
    function ground(x, y) { return read(high, gw, gh, (x - q.x) / 2.5, (y - q.y) / 2.5); }
    /* The same lines as tables, every 12.5 cm, for the many points on the ground */
    function table(line, from, size) { var t = new Float32Array(8 * size + 1); for (var i = 0; i < t.length; i++) t[i] = line(from + i / 8); return t; }
    var RIVER = table(river, q.y, H), BANK = table(bank, q.y, H), LANES = table(lane, q.y, H), ROAD = table(road, q.x, W);

    var s = Scene([q.x, q.y, -12, W, H, 130], ground), R = s.random, put = s.put, thin = sqrt(amount), line = 1.3 * thin;
    s.spacing = 1 / (thin * ref.w / 2 / Math.tan(ref.fov * Math.PI / 360));              // distance between points, for each metre from the first view

    /* Pixels per metre at a place: where the first view looks, and somewhat less where one looks after turning */
    var eye = camera(ref.pos, ref.at.map(function (v, i) { return v - ref.pos[i]; }), ref, ref.w, ref.h), TURNED = [[0, 1], [-0.45, 0.62], [0.45, 0.62], [-1, 0.45], [1, 0.45]];
    function sight(x, y, z) {
      var best = 2.2;
      TURNED.forEach(function (t) {
        var a = x - PIVOT[0], b = y - PIVOT[1], c = cos(t[0]), q = sin(t[0]), p = eye.see(PIVOT[0] + a * c + b * q, PIVOT[1] - a * q + b * c, z);
        if (p[2] > 9 && p[0] > -90 && p[0] < ref.w + 90 && p[1] > -90 && p[1] < ref.h + 90) best = Math.max(best, t[1] * eye.focal * ref.w / p[2]);
      });
      return best;
    }

    /* What stands on each square metre: 1 a tree, 2 a house */
    var cover = new Uint8Array(W * H);
    function fill(x, y, r, what, test) {
      for (var j = Math.max(0, y - r - q.y | 0); j < Math.min(H, y + r - q.y); j++) for (var i = Math.max(0, x - r - q.x | 0); i < Math.min(W, x + r - q.x); i++) if (test(i + 0.5 + q.x - x, j + 0.5 + q.y - y)) cover[j * W + i] = what;
    }
    var T = numbers(d.trees, Uint16Array), trees = [];
    for (i = 0; i < T.length; i += 5) trees.push([q.x + T[i] / 10, q.y + T[i + 1] / 10, T[i + 2] / 100, T[i + 3] / 100, T[i + 4]]);
    trees.forEach(function (t) { fill(t[0], t[1], t[3], 1, function (a, b) { return a * a + b * b < 0.8 * t[3] * t[3]; }); });
    d.buildings.forEach(function (b) { var c = cos(b[4]), e = sin(b[4]); fill(b[0], b[1], b[2] / 2 + b[3] / 2, 2, function (u, v) { return abs(u * c + v * e) < b[2] / 2 && abs(v * c - u * e) < b[3] / 2; }); });

    /* ---- The ground, in tiles of 10 m: the points lie on slanting scan lines ---- */
    var CA = cos(0.42), SA = sin(0.42), dots = new Float32Array(4096);
    for (i = 0; i < 4096; i++) dots[i] = R();
    function mottle(x, y) { x = x / 9 + 900; y = y / 9 + 900; var i = x | 0, j = y | 0; x = smooth(0, 1, x - i); y = smooth(0, 1, y - j); function g(a, b) { return dots[(b & 63) * 64 + (a & 63)]; } return (g(i, j) * (1 - x) + g(i + 1, j) * x) * (1 - y) + (g(i, j + 1) * (1 - x) + g(i + 1, j + 1) * x) * y - 0.5; }
    function tile(X, Y) {
      var z = ground(X, Y), a = X - ref.pos[0], b = Y - ref.pos[1], c = ref.pos[2] - z, k = sight(X, Y, z), dense = Math.min(300, amount * k * k * Math.max(0.12, c / sqrt(a * a + b * b + c * c)) * 1.2);
      var gap = Math.pow(2, Math.round(Math.log2(1.5 / sqrt(dense))));
      s.add(100 * dense, function () {
        var x = X + 10 * R() - 5, y = Y + 10 * R() - 5, a = x * CA + y * SA, b = Math.round((y * CA - x * SA) / gap) * gap + N(gap * 0.12), c, m, wide, r, wet, plot, rows;
        x = clamp(a * CA - b * SA, q.x, q.x + W - 0.01); y = clamp(a * SA + b * CA, q.y, q.y + H - 0.01); a = x - q.x; b = y - q.y;
        c = cover[(b | 0) * W + (a | 0)]; b = 8 * b | 0;
        m = x - RIVER[b]; wide = BANK[b]; r = abs(y - ROAD[8 * a | 0]); wet = abs(m) < wide * 0.93;
        if (c === 2 || c === 1 && R() > 0.4 || wet && R() > 0.01 || r < 6.4 && abs(m) < wide * 1.25) return;
        if (wet) { put(x, y, -4.4, N(0.03), 4, 0.06 + 0.2 * R()); return; }
        a = ground(x, y);
        if (r < 5.6) { c = abs(r) < 0.13 && ((x % 7) + 7) % 7 < 3.6 || abs(r - 4.6) < 0.12; put(x, y, a, N(0.035), c ? 6 : 5, c ? 0.95 : 0.13 + N(0.025)); }
        else if (y > 140 && y < 262 && abs(x - LANES[b]) < 3.2) put(x, y, a, N(0.035), 5, 0.13 + N(0.025));
        else if (m < -22 && y < 112 || m > 16 && y < 18) {
          plot = Math.fround(Math.fround(sin(Math.fround((Math.floor((x + 0.25 * y) / 37) + 3 * Math.floor((y - 0.1 * x) / 29)) * 12.9898))) * 43758.5453); plot -= Math.floor(plot);
          rows = plot > 0.4 ? 0.5 + 0.5 * sin((x * 0.6 + y * 0.8) * TAU / 2.6) : 0;
          put(x, y, a, N(0.035) + 0.35 * rows, 1, 0.28 + 0.42 * plot + 0.1 * rows + N(0.04));
        } else put(x, y, a, N(0.035), 0, 0.42 + 0.16 * mottle(x, y) + N(0.05));
      });
    }
    for (y = q.y + 5; y < q.y + H; y += 10) for (x = q.x + 5; x < q.x + W; x += 10) tile(x, y);

    /* ---- Houses, water tower, trees ---- */
    d.buildings.forEach(function (b) {
      var x = b[0], y = b[1], w = b[2], e = b[3], turn = b[4], h = b[5], z = ground(x, y), k = Math.min(23, sight(x, y, z + h) * 1.05 * thin), bright = 0.34 + 0.2 * ((x * 7 + y * 3) % 1), c = cos(turn), n = sin(turn), own = dice(x * 31 + y | 0);
      function onRoof(up, slope) { s.add(1.2 * w * e * k * k, function () { var a = (R() - 0.5) * (w + up), b = (R() - 0.5) * (e + up); put(x + a * c - b * n, y + a * n + b * c, z, slope(a, b) + N(0.03), 3, bright + 0.12 + N(0.04)); }); }
      if (b[6] === 'gable') {
        s.block(x, y, z, w, e, turn, -1, h * 0.66, 3, bright, k * 0.9);
        onRoof(1.4, function (a, b) { return h * 0.66 + (1 - abs(b) / (e / 2 + 0.7)) * h * 0.42; });
        return;
      }
      s.block(x, y, z, w, e, turn, -1, h, 3, bright, k, true, true);
      for (var i = 0; i < Math.floor(w * e / 90); i++) { var a = (own() - 0.5) * 0.72 * w, f = (own() - 0.5) * 0.68 * e; s.block(x + a * c - f * n, y + a * n + f * c, z, 2 + 3 * own(), 2 + 2 * own(), turn, h, h + 1.2 + 2 * own(), 3, bright + 0.1, k); }
      if (b[6] === 'saw') onRoof(0, function (a) { return h + 0.4 + (a + w) % 7.6 / 7.6 * 3.1; });
    });
    x = d.tank[0]; y = d.tank[1]; z = ground(x, y); k = sight(x, y, z + d.tank[2]);
    s.add(330 * k * k * amount, function () { var a = R() * TAU; put(x + 4.6 * cos(a), y + 4.6 * sin(a), z, d.tank[2] - 5.5 * R(), 3, 0.5 + N(0.05)); });
    s.add(165 * k * k * amount, function () { var a = R() * TAU, r = sqrt(R()); put(x + 4.6 * r * cos(a), y + 4.6 * r * sin(a), z, d.tank[2] + 1.4 * (1 - r * r), 3, 0.6 + N(0.05)); });
    for (i = 0; i < 6; i++) { var px = x + 3.6 * cos(i * TAU / 6), py = y + 3.6 * sin(i * TAU / 6); s.line([px, py, z], [px, py, z + d.tank[2] - 5.5], 24 * k * 6 * line, 3, 0.4, 0.1); }
    trees.forEach(function (t) { var z = ground(t[0], t[1]); s.tree(t[0], t[1], z, t[2], t[3], t[4], sight(t[0], t[1], z + t[2] / 2) * thin * (t[1] > 290 ? 0.82 : 1)); });

    /* ---- Power line: masts of steel bars and seven wires ---- */
    var P = d.pylons, L = P[P.length - 1], ux = L[0] - P[0][0], uy = L[1] - P[0][1], tops = [], ARMS = [[21, 6.2], [25.5, 5], [30, 3.6]];
    k = sqrt(ux * ux + uy * uy); ux /= k; uy /= k;
    P.forEach(function (p) {
      var x = p[0], y = p[1], z = ground(x, y), k = sight(x, y, z + 18) * 1.5 * line, up = [0, 6, 11.5, 16, 20.5, 26, 33], wide = [3.3, 2.55, 1.9, 1.35, 0.95, 0.7, 0.12];
      var corner = up.map(function (h, i) { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { return [x + wide[i] * (ux * c[0] - uy * c[1]), y + wide[i] * (uy * c[0] + ux * c[1]), z + h]; }); });
      function bar(a, b, k) { s.line(a, b, k * sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2])), 7, 0.65, 0.02); }
      for (var i = 0; i < 6; i++) for (var c = 0; c < 4; c++) { bar(corner[i][c], corner[i + 1][c], k); bar(corner[i][c], corner[i + 1][(c + 1) % 4], 0.8 * k); bar(corner[i][c], corner[i][(c + 1) % 4], 0.7 * k); }
      ARMS.forEach(function (a) { [-1, 1].forEach(function (e) { var end = [x - uy * a[1] * e, y + ux * a[1] * e, z + a[0]]; bar([x, y, z + a[0] + 1.5], end, k); bar([x, y, z + a[0]], end, k); }); });
      tops.push([x, y, z]);
    });
    for (i = 0; i < tops.length - 1; i++) ARMS.concat([[33, 0]]).forEach(function (a) {
      (a[1] ? [-1, 1] : [1]).forEach(function (e) {
        var A = tops[i], B = tops[i + 1], sx = -uy * a[1] * e, sy = ux * a[1] * e, h = a[0] - (a[1] ? 1.3 : 0), k = sight((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 25) * 1.4 * line, l = sqrt((A[0] - B[0]) * (A[0] - B[0]) + (A[1] - B[1]) * (A[1] - B[1]));
        s.line([A[0] + sx, A[1] + sy, A[2] + h], [B[0] + sx, B[1] + sy, B[2] + h], l * Math.min(40, k), 7, 0.75, 0.03, 4.2);
      });
    });

    /* ---- Bridge, cars, lamps ---- */
    var X = 6; for (i = 0; i < 8; i++) X = river(road(X));
    k = Math.min(22, sight(X, 126, 2) * 1.05 * thin);
    s.add(46 * 12.6 * k * k, function () { var x = X + 46 * R() - 23, b = 12.6 * R() - 6.3, m = abs(b) < 0.13 && ((x % 7) + 7) % 7 < 3.6 || abs(abs(b) - 4.6) < 0.12; put(x, road(x) + b, 1.4, 0.05 + N(0.03), m ? 6 : 9, m ? 0.95 : 0.24 + N(0.03)); });
    [-6.3, 6.3].forEach(function (b) {
      s.add(46 * k * 9, function () { var x = X + 46 * R() - 23; put(x, road(x) + b, 1.4, R() < 0.5 ? 1.2 : 1.2 * R(), 9, 0.55 + N(0.05)); });
      s.add(50 * k * k, function () { var x = X + 46 * R() - 23; put(x, road(x) + b, 1.4, -1.5 * R(), 9, 0.35 + N(0.05)); });
      [-9, 9].forEach(function (a) { s.add(11 * k * k, function () { put(X + a + 1.6 * R() - 0.8, road(X + a) + b * (0.48 + 0.41 * R()), -4.6, 5.2 * R(), 9, 0.35 + N(0.05)); }); });
    });
    d.cars.forEach(function (c) {
      var x = c[0], y = c[1], z = abs(x - X) < 23 && y < 140 ? 1.45 : ground(x, y), k = Math.min(45, sight(x, y, z) * 1.5 * thin);
      s.block(x, y, z, 4.4, 1.8, c[2], 0.25, 0.95, 8, 0.5, k); s.block(x - 0.2, y, z, 2.3, 1.6, c[2], 0.95, 1.5, 8, 0.35, k);
    });
    d.lamps.forEach(function (p) { var z = ground(p[0], p[1]), k = sight(p[0], p[1], z) * 1.1 * line; s.line([p[0], p[1], z], [p[0], p[1], z + 8], 8 * k, 3, 0.6, 0.03); s.line([p[0], p[1], z + 8], [p[0], p[1] - 2.2, z + 8.3], 2.2 * k, 3, 0.6, 0.03); });
    return s;
  }

  var VALLEY = 'uniform vec3 uWave,uEye;uniform vec4 uArea,uShow;uniform sampler2D uMap;uniform ivec2 uView;uniform float uSpace;' +
    'void main(){vec3 p=place();float g=p.z-HIGH,t=clamp((uWave.z-distance(p.xy,uWave.xy))/46.,0.,1.);vec3 c=paint(uView.y,g);if(t<1.)c=mix(paint(uView.x,g),c,t)+vec3(.5,.62,.66)*t*(1.-t)*2.2;' +
    'vec2 q=(p.xy-uArea.xy)/uArea.zw,m=vec2(0.);bool inside=q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.;if(inside)m=textureLod(uMap,q,0.).rg;' +
    'float seen=max(m.g*uShow.w,clamp((uShow.z-distance(p.xy,uShow.xy))/40.,0.,1.));' +
    'if(RANDOM>=seen){if(RANDOM<(m.g>0.||!inside?.04:.16)&&HIGH<.25)c=vec3(.09,.2,.31);else{none();return;}}' +
    'put(p,mix(c,vec3(.86,1.,1.),m.r*.72),uSpace*distance(p,uEye)*(1.+m.r*.35)*(KIND==7?.62:1.));}';

  G.valley = function (section, ui) {
    var canvas = document.createElement('canvas'), stage = Stage(canvas, VALLEY), ref = PHONE.matches ? SMALL : LARGE;
    canvas.setAttribute('aria-hidden', 'true');
    return load('scan-campus.js').then(function (d) { return begin(valley(d, ref, ref.amount)); }).then(function (c) { return fly(section, canvas, stage, c, ref, ui); });
  };

  function fly(section, canvas, stage, c, ref, ui) {
    var gl = stage.gl, box = section.querySelector('.hero-pic'), cloud = stage.cloud(c), complete = false, small = ref === SMALL, i, k, X0 = c.box[0], Y0 = c.box[1];

    /* What is on top at each place, in squares of 2 m: for the pointer and the drone */
    var S = 2, tw = Math.ceil(c.box[3] / S), th = Math.ceil(c.box[4] / S), top = new Float32Array(tw * th).fill(-99), which = new Int32Array(tw * th).fill(-1), wires = [];
    for (i = 0; i < c.n; i++) {
      if (c.kind(i) === 7) { if (c.high(i) > 5 && i % 3 === 0) wires.push([c.x(i), c.y(i), c.z(i), i]); continue; }
      k = ((c.y(i) - Y0) / S | 0) * tw + ((c.x(i) - X0) / S | 0);
      if (c.z(i) > top[k]) { top[k] = c.z(i); which[k] = i; }
    }
    function place(x, y) { return clamp((y - Y0) / S | 0, 0, th - 1) * tw + clamp((x - X0) / S | 0, 0, tw - 1); }
    function surface(x, y) { var t = top[place(x, y)]; return t > -90 ? t : c.ground(x, y); }
    /* The same in squares of 16 m, for what must not be flown into */
    var bw = Math.ceil(tw / 8), bh = Math.ceil(th / 8), roof = new Float32Array(bw * bh).fill(-9);
    for (k = 0; k < top.length; k++) { i = (k / tw / 8 | 0) * bw + (k % tw / 8 | 0); roof[i] = Math.max(roof[i], top[k]); }
    function clear(x, y) {
      var u = (x - X0) / S / 8 - 0.5, v = (y - Y0) / S / 8 - 0.5, i = clamp(Math.floor(u), 0, bw - 2), j = clamp(Math.floor(v), 0, bh - 2), k = j * bw + i;
      u = clamp(u - i, 0, 1); v = clamp(v - j, 0, 1);
      return (roof[k] * (1 - u) + roof[k + 1] * u) * (1 - v) + (roof[k + bw] * (1 - u) + roof[k + bw + 1] * u) * v;
    }

    /* The map of the survey: how recently and how well each square was scanned */
    var N = AREA.nx * AREA.ny, heat = new Float32Array(N), done = new Float32Array(N), inside = new Float32Array(N), map = new Uint8Array(2 * N), CX = AREA.w / AREA.nx, CY = AREA.h / AREA.ny, total = 0;
    var showMap = stage.map(2, gl.RG, AREA.nx, AREA.ny);

    /* ---- What is going on ---- */
    var view = 'class', VIEWS = { height: 0, intensity: 1, 'class': 2 }, before = 2, wave = { x: 0, y: 0, r: 1e5 }, show = { x: 0, y: 0, r: 1e5, grow: 0 };
    var turn = 0, tilt = 0, zoom = 1, turnTo = 0, tiltTo = 0, zoomTo = 1, sway = 0, idle = 99, still = 1;       // the camera
    var drone = { x: 60, y: 90, z: 60, vx: 0, vy: 0 }, pointer = null, goal = null, keys = {}, spin = 0, clock = 0, paused = false;
    var survey = null, best = 0, cam = null, W = 0, H = 0, ratio = 1, first = true;
    try { best = Number(localStorage.getItem('labSurvey')) || 0; } catch (e) { /* not available */ }

    var tag = document.createElement('div');
    tag.className = 'scan-tag'; tag.setAttribute('aria-hidden', 'true'); tag.hidden = true;
    box.append(canvas, tag);

    var side = unit(cross([ref.at[0] - ref.pos[0], ref.at[1] - ref.pos[1], 0], [0, 0, 1])), from0 = ref.pos.map(function (v, i) { return v - PIVOT[i]; }), to0 = ref.at.map(function (v, i) { return v - ref.pos[i]; });
    function look() {
      function turned(v, t, far) {        // tilt about the horizontal axis through the pivot, then turn about the vertical one
        var s = sin(t), k = cos(t), q = cross(side, v), along = dot(side, v) * (1 - k), a = turn + sway;
        v = v.map(function (x, i) { return (x * k + q[i] * s + side[i] * along) * far; });
        return [v[0] * cos(a) - v[1] * sin(a), v[0] * sin(a) + v[1] * cos(a), v[2]];
      }
      var t = -tilt, tries = 0, p;
      for (;; t -= 0.02) {                 // stay above trees and hills
        p = turned(from0, t, zoom).map(function (v, i) { return v + PIVOT[i]; });
        if (p[2] > clear(p[0], p[1]) + 12 || ++tries > 60) return camera(p, turned(to0, t, 1), ref, W, H);
      }
    }

    /* The first thing that the ray through a pixel meets */
    function hit(x, y) {
      var d = cam.ray(x, y), p = cam.pos, t = 12, z, near = 1e9, wire = null;
      for (; t < 1100; t += 0.8 + t * 0.004) {
        x = p[0] + d[0] * t; y = p[1] + d[1] * t; z = p[2] + d[2] * t;
        if (x < X0 || y < Y0 || x > X0 + c.box[3] || y > Y0 + c.box[4]) { if (d[2] >= 0 || t > 900) return null; continue; }
        if (z <= surface(x, y)) break;
      }
      if (t >= 1100) return null;
      wires.forEach(function (w) {
        var a = w[0] - p[0], b = w[1] - p[1], e = w[2] - p[2], s = a * d[0] + b * d[1] + e * d[2], q = a * a + b * b + e * e - s * s;
        if (s > 0 && s < t && q < near && q < s * s * 1.2e-5) { near = q; wire = w; }
      });
      return wire ? { x: wire[0], y: wire[1], i: wire[3] } : { x: x, y: y, i: which[place(x, y)] };
    }

    var NAMES = ['Open ground', 'Field', 'Tree', 'Building', 'River', 'Road', 'Road marking', 'Power line', 'Vehicle', 'Bridge'];
    function describe(h) {
      if (h.i < 0) return c.ground(h.x, h.y) < -2.5 ? 'River: the water returns hardly any light' : NAMES[0];
      var kind = c.kind(h.i), up = c.high(h.i), name = kind === 2 && up < 2 ? 'Low plants' : NAMES[kind];
      if (view === 'intensity') return name + ', return strength ' + Math.round(100 * c.strength(h.i)) + ' %';
      return kind === 2 && up >= 2 || kind === 3 || kind === 7 || kind === 8 ? name + ', ' + (up < 10 ? up.toFixed(1) : Math.round(up)) + ' m ' + (kind === 7 ? 'above ground' : 'high') : name;
    }

    /* ---- The drone ---- */
    function steer(dt) {
      var to, fast = survey ? 130 : 70, gain = survey ? 3.6 : 2.6, dx, dy, d, v;
      if (survey && (keys.ArrowLeft || keys.ArrowRight || keys.ArrowUp || keys.ArrowDown)) {
        var a = turn + sway, kx = (keys.ArrowRight || 0) - (keys.ArrowLeft || 0), ky = (keys.ArrowUp || 0) - (keys.ArrowDown || 0);
        to = { x: drone.x + 60 * (kx * cos(a) - ky * sin(a)), y: drone.y + 60 * (kx * sin(a) + ky * cos(a)) }; idle = 0;
      } else if (goal && idle < (survey ? 2.2 : 7)) to = goal;
      else if (survey) to = nearestGap(dt);
      else if (CALM || paused) to = drone;
      else to = { x: 104 + 128 * sin(clock * 0.16), y: 150 + 92 * sin(clock * 0.23 + 1.1) };
      to = { x: clamp(to.x, AREA.x, AREA.x + AREA.w), y: clamp(to.y, AREA.y, AREA.y + AREA.h) };
      dx = to.x - drone.x; dy = to.y - drone.y; d = sqrt(dx * dx + dy * dy) || 1; v = Math.min(fast, d * gain);
      drone.vx += (dx / d * v - drone.vx) * Math.min(1, dt * 5); drone.vy += (dy / d * v - drone.vy) * Math.min(1, dt * 5);
      drone.x += drone.vx * dt; drone.y += drone.vy * dt; drone.z += (clear(drone.x, drone.y) + 24 - drone.z) * Math.min(1, dt * 2.5);
    }
    /* Autopilot: the nearest square that is still dark, preferably straight ahead */
    var gap = null, think = 0;
    function nearestGap(dt) {
      think -= dt;
      if (!gap || think < 0) {
        think = 0.22; gap = null;
        for (var j = 1, low = 1e9; j < AREA.ny; j += 2) for (var i = 1; i < AREA.nx; i += 2) if (done[j * AREA.nx + i] < 0.5) {
          var x = AREA.x + (i + 0.5) * CX, y = AREA.y + (j + 0.5) * CY, dx = x - drone.x, dy = y - drone.y, d = sqrt(dx * dx + dy * dy) + 1, cost = d * (1.6 - (dx * drone.vx + dy * drone.vy) / d / 130);
          if (cost < low) { low = cost; gap = { x: x + dx / d * 18, y: y + dy / d * 18 }; }
        }
      }
      return gap || drone;
    }

    function scan(dt) {
      var R = survey ? 31 : 13, cool = Math.exp(-dt * (survey ? 2.2 : 1.1)), i, j, k;
      for (k = 0; k < N; k++) heat[k] *= cool;
      var i0 = Math.max(0, Math.floor((drone.x - R - AREA.x) / CX)), i1 = Math.min(AREA.nx - 1, Math.ceil((drone.x + R - AREA.x) / CX)), j0 = Math.max(0, Math.floor((drone.y - R - AREA.y) / CY)), j1 = Math.min(AREA.ny - 1, Math.ceil((drone.y + R - AREA.y) / CY));
      for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
        var dx = AREA.x + (i + 0.5) * CX - drone.x, dy = AREA.y + (j + 0.5) * CY - drone.y, b = 1 - smooth(0.72, 1, sqrt(dx * dx + dy * dy) / R);
        k = j * AREA.nx + i;
        heat[k] = Math.max(heat[k], b * (survey ? 0.75 : 0.62));
        if (survey) done[k] = Math.min(1, done[k] + b * dt * 9);
      }
      for (k = 0; k < N; k++) { map[2 * k] = heat[k] * 255; map[2 * k + 1] = done[k] * 255; }
      showMap(map);
    }

    /* The drone and its cone of laser pulses */
    function drawDrone(dt) {
      if (!paused) spin += dt * (survey ? 5 : 2.2);
      var R = survey ? 27 : 11, rays = small ? 22 : 34, j, k, a, s, px = small ? 0.8 : 1, big = small ? 1.25 : 1;
      for (j = 0; j < rays; j++) {
        a = spin + j / rays * TAU;
        var ex = drone.x + R * cos(a), ey = drone.y + R * sin(a), ez = surface(ex, ey) + 0.3;
        stage.light(ex, ey, ez, 5.5 * px, 0.75, 1, 1, 0.85);
        for (k = 0; k < 11; k++) { s = (k + (clock * 1.7 + j * 0.37) % 1) / 11; stage.light(drone.x + (ex - drone.x) * s, drone.y + (ey - drone.y) * s, drone.z - 1.5 + (ez - drone.z + 1.5) * s, 2.4 * px, 0.35, 0.85, 1, 0.34); }
      }
      function part(x, y, z, size, l) { x *= big; y *= big; stage.light(drone.x + x, drone.y + y, drone.z + z - (x * drone.vx + y * drone.vy) * 0.006, size * px, 0.95 * l, l, l, 1); }
      for (j = 0; j < 4; j++) {
        var cx = j % 2 ? 4 : -4, cy = j < 2 ? 4 : -4;
        for (k = 1; k < 8; k++) part(cx * k / 8, cy * k / 8, 0, 2.6, 0.8);
        for (k = 0; k < 20; k++) { a = k / 20 * TAU; s = 0.35 + 0.65 * Math.pow(abs(cos(a + clock * 23 * (j % 3 ? 1 : -1))), 6); part(cx + 2.7 * cos(a), cy + 2.7 * sin(a), 0.7, 2.6, s); }
      }
      for (k = 0; k < 12; k++) { a = k / 12 * TAU; part(1.5 * cos(a), 1.5 * sin(a), 0.4, 3, 0.9); part(1.5 * cos(a), 1.5 * sin(a), -0.5, 3, 0.7); }
      part(0, 0, -1.3, 9, 1);
    }

    /* ---- One picture ---- */
    function step(dt) {
      W = box.clientWidth; H = box.clientHeight;
      if (!W) return false;
      if (!complete) { complete = c.make(13); cloud.more(); play.busy = !complete; }
      ratio = play.sharp(); stage.size(Math.max(1, Math.round(W * ratio)), Math.max(1, Math.round(H * ratio)));
      idle += dt; if (!paused) clock += dt;
      var ease = 1 - Math.exp(-dt * (survey ? 3 : 7)), share = play.share(c), s = 1.35 * c.spacing / sqrt(share);
      still += ((pointer || idle < 5 || survey || CALM ? 0 : 1) - still) * Math.min(1, dt * 0.8); sway = 0.075 * sin(clock * 0.22) * still;
      turn += (turnTo - turn) * ease; tilt += (tiltTo - tilt) * ease; zoom += (zoomTo - zoom) * ease;
      cam = look();

      if (pointer && !pointer.drag) { var h = hit(pointer.x, pointer.y); if (h) { goal = h; if (pointer.moved) { idle = 0; pointer.moved = false; } } point(h); } else tag.hidden = true;
      steer(dt); scan(dt); drawDrone(dt);
      if (wave.r < 1e4) { wave.r += dt * 330; if (wave.r > 900) wave.r = 1e5; }
      if (show.grow > 0 && show.r < 1e4) { show.r += dt * show.grow; if (show.r > 1100) { show.r = 1e5; show.grow = 0; done.fill(0); } }
      if (show.grow < 0) { show.r = Math.max(0, show.r + dt * show.grow); if (!show.r) show.grow = 0; }
      if (survey) progress(dt);

      stage.begin(cam, 1.2 * ratio, 7 * ratio, 30);
      var u = stage.u;
      gl.uniform2i(u.uView, before, VIEWS[view]); gl.uniform3f(u.uWave, wave.x, wave.y, wave.r); gl.uniform4f(u.uArea, AREA.x, AREA.y, AREA.w, AREA.h); gl.uniform4f(u.uShow, show.x, show.y, show.r, survey || show.grow > 0 ? 1 : 0);
      gl.uniform1i(u.uMap, 2); gl.uniform1f(u.uSpace, s); gl.uniform3fv(u.uEye, ref.pos);
      stage.draw(cloud, Math.round(share * c.max));
      stage.end(cam, { ratio: ratio, fog: [330 * Math.max(1, zoom), 900 * Math.max(1, zoom)], edge: 3.4, glow: 0.2 });
      if (first) { first = false; section.classList.add('live'); ui.ready(); }
      return !(complete && (CALM || paused) && !pointer && !survey && idle > 3 && wave.r > 1e4 && show.r > 1e4);
    }

    function point(h) {
      if (!h || survey) { tag.hidden = true; return; }
      var text = describe(h);
      if (tag.textContent !== text) tag.textContent = text;
      tag.hidden = false;
      tag.style.transform = 'translate(' + Math.round(clamp(pointer.x + 18, 8, W - tag.offsetWidth - 8)) + 'px,' + Math.round(clamp(pointer.y - 44, 8, H - 40)) + 'px)';
    }

    /* ---- "Scan it yourself" ---- */
    function progress(dt) {
      var n = 0, seen = 0;
      survey.time += dt;
      for (var k = 0; k < N; k++) { if (done[k] >= 0.5) n++; seen += inside[k] * done[k]; }
      survey.part = n / N;
      if (survey.part > 0.975) finish(); else ui.progress(survey.part, Math.round(seen), survey.time);
    }
    function start() {
      inside.fill(0); total = 0;
      for (var i = 0; i < c.n; i++) {
        var x = (c.x(i) - AREA.x) / CX, y = (c.y(i) - AREA.y) / CY;
        if (x >= 0 && y >= 0 && x < AREA.nx && y < AREA.ny) { inside[(y | 0) * AREA.nx + (x | 0)]++; total++; }
      }
      survey = { time: 0, part: 0 }; done.fill(0); heat.fill(0); gap = null; goal = null; idle = 1;
      show = { x: drone.x, y: drone.y, r: Math.min(show.r, 420), grow: -900 };
      tiltTo = small ? 0.62 : 0.5; zoomTo = small ? 1.12 : 1.02; turnTo = 0; turn = ((turn + Math.PI) % TAU + TAU) % TAU - Math.PI;
      section.classList.add('flying'); play.wake();
    }
    function stop() {
      survey = null; keys = {}; show = { x: drone.x, y: drone.y, r: 0, grow: 420 };
      tiltTo = 0; zoomTo = 1; idle = 0; section.classList.remove('flying'); play.wake();
    }
    function finish() {
      var time = survey.time, former = best;
      if (!best || time < best) { best = time; try { localStorage.setItem('labSurvey', String(best)); } catch (e) { /* not available */ } }
      stop(); ui.done(total, time, former);
    }

    /* ---- Pointer, touch and keys ---- */
    function where(e) { var r = box.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function free(e) { return !e.target.closest('a,button,.scan-panel,.hero-text > *') && (!PHONE.matches || box.contains(e.target)); }
    var down = null, fingers = {};
    section.addEventListener('pointerdown', function (e) {
      if (!free(e) || e.button > 0) return;
      var p = where(e); fingers[e.pointerId] = p;
      down = { id: e.pointerId, x: p.x, y: p.y, turn: turnTo, tilt: tiltTo, far: 0, touch: e.pointerType === 'touch' };
      if (survey) { pointer = { x: p.x, y: p.y, moved: true }; play.wake(); }
      if (!down.touch || survey) try { section.setPointerCapture(e.pointerId); } catch (x) { /* gone already */ }
    });
    section.addEventListener('pointermove', function (e) {
      var p = where(e);
      if (fingers[e.pointerId]) fingers[e.pointerId] = p;
      var two = Object.keys(fingers);
      if (two.length > 1 && !survey) {                                     // two fingers: closer or further away
        var a = fingers[two[0]], b = fingers[two[1]], d = sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
        if (down && down.pinch) zoomTo = clamp(down.zoom * down.pinch / d, 0.45, 1.6); else if (down) { down.pinch = d; down.zoom = zoomTo; }
        idle = 0; play.wake(); return;
      }
      if (down && down.id === e.pointerId && !survey) {
        var dx = p.x - down.x, dy = p.y - down.y;
        down.far = Math.max(down.far, abs(dx) + abs(dy));
        if (down.far > 6) {
          turnTo = down.turn + dx * 0.0052; if (!down.touch) tiltTo = clamp(down.tilt + dy * 0.0032, -0.06, 1.1);
          pointer = { x: p.x, y: p.y, drag: true }; idle = 0; section.classList.add('turning'); play.wake();
        }
        return;
      }
      if (e.pointerType === 'touch' && !survey) return;
      if (!free(e) && !survey) { pointer = null; return; }
      pointer = { x: p.x, y: p.y, moved: true }; play.wake();
    });
    function up(e) {
      delete fingers[e.pointerId];
      if (!down || down.id !== e.pointerId) return;
      var tap = down.far <= 6 && e.type === 'pointerup', p = where(e), touch = down.touch;
      down = null; section.classList.remove('turning');
      pointer = touch && !tap || touch && survey ? null : { x: p.x, y: p.y, moved: true };
      if (touch && tap && !survey) setTimeout(function () { if (!down) pointer = null; }, 2600);
      play.wake();
    }
    section.addEventListener('pointerup', up); section.addEventListener('pointercancel', up);
    section.addEventListener('pointerleave', function (e) { if (!down && e.pointerType !== 'touch') pointer = null; });      // a finger always "leaves" after a tap
    section.addEventListener('wheel', function (e) {                       // Ctrl and wheel, or two fingers on a touchpad
      if (!e.ctrlKey || survey || !free(e)) return;
      e.preventDefault(); zoomTo = clamp(zoomTo * Math.exp(e.deltaY * 0.0022), 0.45, 1.6); idle = 0; play.wake();
    }, { passive: false });
    document.addEventListener('keydown', function (e) {
      if (!survey || !/^Arrow|^Escape$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { stop(); ui.stopped(); } else { keys[e.key] = 1; e.preventDefault(); }
      play.wake();
    });
    document.addEventListener('keyup', function (e) { delete keys[e.key]; });
    canvas.addEventListener('webglcontextlost', function () { section.classList.remove('live', 'flying'); canvas.remove(); tag.remove(); ui.lost(); });

    var play = player(box, step);
    return section.scan = {
      colour: function (v) {
        if (v === view) return;
        before = VIEWS[view]; view = v; wave = { x: drone.x, y: drone.y, r: CALM ? 1e5 : 0 }; play.wake();
      },
      start: start, stop: stop, turn: function (by) { turnTo += by; idle = 0; play.wake(); },
      pause: function (on) { paused = on; play.wake(); },
      state: function () { return { turn: turn, tilt: tilt, zoom: zoom, drone: drone, survey: survey, level: play.level, ratio: ratio, tag: tag.hidden ? '' : tag.textContent, view: view, points: c.n, of: c.max, complete: complete, show: show.r, paused: paused }; }
    };
  }

  /* ============================================================
     6. THE STREET
     196 m of a street that repeats itself. x points to the right, y ahead; the lab's
     car keeps to the left, as everyone does in India.
     ============================================================ */
  var LONG = 196, LANE = 2.6, GAP = 0.35;
  var WIDE = { w: 1600, h: 1000, fov: 62, px: 0.4, py: 0.5, cx: 0.7, cy: 0.385, near: 0.6, far: 260 };       // as css/img/drive.webp
  var TALL = { w: 500, h: 900, fov: 44, px: 0.5, py: 0, cx: 0.52, cy: 0.145, near: 0.6, far: 260 };          // as css/img/drive-small.webp

  /* Vehicles, by their outline from the rear to the front: metres from the rear, height of the roof there and of
     the lower edge of the windows. half: half the width, roof: the roof is that much narrower, wheels: where, and their radius */
  var CAR = { half: 0.86, roof: 0.78, line: [[0, 0.92, 0.92], [0.08, 1.02, 1], [0.44, 1.44, 1], [1.2, 1.52, 0.98], [2.2, 1.45, 0.95], [2.95, 0.98, 0.94], [3.75, 0.8, 0.8], [3.9, 0.62, 0.62]], wheels: [0.72, 3.12, 0.31] };
  var BUS = { half: 1.25, roof: 0.94, line: [[0, 2.95, 1.6], [0.2, 3.15, 1.6], [10.5, 3.15, 1.6], [10.85, 2.9, 1.5], [11, 1.3, 1.3]], wheels: [2.6, 8.9, 0.48] };
  var AUTO = { half: 0.66, roof: 0.86, line: [[0, 1.05, 1.05], [0.12, 1.62, 1.05], [0.6, 1.74, 1], [1.75, 1.7, 0.95], [2.1, 1.15, 0.95], [2.6, 0.75, 0.75]], wheels: [0.5, 2.25, 0.22] };

  function vehicle(s, m, x0, y0, dir, count) {        // dir: 1 drives ahead, -1 comes towards us
    var R = s.random, line = m.line, L = line[line.length - 1][0], low = m.wheels[2] * 0.85, wheel = m.wheels[2];
    function put(x, t, z, strength) { s.put(x0 + dir * x, y0 + dir * (t - L / 2), 0, z, 8, strength, true); }
    function either(x) { return R() < 0.5 ? -x : x; }
    s.add(count, function () {
      var t = L * R(), i = 1; while (i < line.length - 1 && line[i][0] < t) i++;
      var a = line[i - 1], b = line[i], f = (t - a[0]) / (b[0] - a[0]), top = a[1] + (b[1] - a[1]) * f, belt = Math.min(top, a[2] + (b[2] - a[2]) * f), steep = abs(b[1] - a[1]) / (b[0] - a[0]);
      var half = m.half * (1 - 0.1 * Math.pow(abs(2 * t / L - 1), 5)), roof = half * m.roof, body = belt - low, glass = 1.4 * (top - belt), u = R() * (body + glass + roof);
      if (u < body) { if (m.wheels.slice(0, 2).some(function (w) { return abs(t - w) < 1.2 * wheel && low + u < 2.1 * wheel; })) return; put(either(half), t, low + u, 0.55 + N(0.05)); }
      else if ((u -= body) < glass) { u /= glass; if (t % 1.25 > 0.12 && u > 0.08 && u < 0.9 && R() < 0.85) return; put(either(half + (roof - half) * u), t, belt + (top - belt) * u, 0.35 + N(0.05)); }
      else { if (steep > 0.5 && steep < 3 && R() < 0.7) return; put(either(roof * R()), t, top + N(0.004), 0.5 + N(0.05)); }
    });
    s.add(count * 0.2, function () {                    // the back with lights and number plate, and the front
      var back = R() < 0.62, z = low + R() * (line[back ? 0 : line.length - 1][1] - low + (back ? 0.05 : 0.1)), x = m.half * 0.9 * (2 * R() - 1), a = abs(x) / m.half;
      put(x, back ? 0 : L, z, back && (a > 0.68 && z > 0.7 && z < 0.95 || a < 0.3 && z > 0.5 && z < 0.64) ? 1 : 0.45 + N(0.04));
    });
    s.add(count * 0.1, function () { var a = R() * TAU, r = wheel * (R() < 0.65 ? 1 : sqrt(R())); put(either(m.half - 0.05 - 0.12 * R()), m.wheels[R() < 0.5 ? 0 : 1] + r * cos(a), wheel + r * sin(a), 0.18 + N(0.03)); });
  }

  function street(amount) {
    var s = Scene([-40, 0, -0.5, 80, LONG, 20], function () { return 0; }), R = s.random, put = s.put, own = dice(23), i, y;
    /* The scanner turns while the car drives on, so its lines lie slanting across the street */
    s.lines = function (x, y, kind) { y = (Math.round((y - 0.16 * x) / GAP) + N(kind === 2 ? 0.22 : 0.05)) * GAP + 0.16 * x; return y - LONG * Math.floor(y / LONG); };

    s.add(11 * LONG * 95 * amount, function () {
      var x = 11 * R() - 5.5, y = LONG * R(), a = abs(x), mark = a < 0.09 && y % 7 < 3 || abs(a - 5.1) < 0.08 || y > 118 && y < 121.5 && a < 4.8 && (x + 20) % 1.1 < 0.55;
      put(x, y, 0, 0.1 - 0.003 * x * x + N(0.006), mark ? 6 : 5, mark ? 1 : 0.14 + N(0.03));
    });

    [-1, 1].forEach(function (e) {
      s.add(2.5 * LONG * 60 * amount, function () { put(e * (5.5 + 2.5 * R()), LONG * R(), 0, 0.01 + N(0.02), 0, 0.36 + N(0.05)); });                                  // shoulder
      s.add(LONG * 28 * amount, function () { put(e * 8, LONG * R(), 0, 0.2 * R(), 9, 0.6 + N(0.05)); });                                                              // kerb
      s.add(2.6 * LONG * 70 * amount, function () { var x = 8 + 2.6 * R(), y = LONG * R(); put(e * x, y, 0, 0.2 + N(0.006), 5, (Math.floor(x / 0.65) + Math.floor(y / 0.7)) % 2 ? 0.5 : 0.36); });   // footpath
      s.add(28 * LONG * 13 * amount, function () { var x = 10.6 + 28 * R() * R(); put(e * x, LONG * R(), 0, 0.12 + N(0.04), 0, 0.42 + N(0.06)); });                     // gardens
      s.add(LONG * 110 * amount, function () { var y = LONG * R(), h = R() < 0.25 ? 1.5 : 1.5 * R(); if ((y + 9 * e) % 28 > 4.5) put(e * 12.8, y, 0, h, 3, 0.45 + N(0.05)); });    // garden wall with gates

      /* Houses with storeys, windows, sunshades, a balcony here and there and a water tank on the roof */
      for (y = 3 + 5 * own(); y < LONG - 13;) {
        house(e, y, Math.min(13 + 12 * own(), LONG - y - 1), 3.3 * (2 + Math.floor(own() * 3.4)), 15.5 + 3.5 * own(), 9 + 4 * own(), 0.36 + 0.3 * own(), own() < 0.5, own());
        y += 18 + 9 * own() + 7 * own();
      }
      for (y = 4 + 3 * own(); y < LONG - 3; y += 11.5 + 3.5 * own()) if (own() < 0.86) s.tree(e * (9.5 + 0.4 * own()), y, 0.2, 6.6 + 4 * own(), 2 + 1.5 * own(), false, 12.5 * sqrt(amount));
      for (i = 0; i < 26; i++) s.tree(e * (13.6 + 1.2 * own()), LONG * own(), 0, 1.1 + 1.2 * own(), 0.6 + 0.4 * own(), false, 17 * sqrt(amount));                       // bushes
      for (y = e > 0 ? 7 : 21; y < LONG; y += 28) { s.line([e * 8.3, y, 0.2], [e * 8.3, y, 8.6], 330 * amount, 3, 0.7, 0.03); s.line([e * 8.3, y, 8.6], [e * 6.2, y, 9], 110 * amount, 3, 0.7, 0.03); s.line([e * 6.5, y, 8.9], [e * 5.8, y, 9], 90 * amount, 3, 1, 0.07); }   // lamps
      for (i = 0; i < 5; i++) person(e * (8.7 + 1.4 * own()), LONG * own(), 1.55 + 0.25 * own());
    });

    function house(e, y0, w, h, x0, deep, bright, balcony, dice) {
      function wall(across, z, back, strength) { put(e * (x0 + back), y0 + across, 0, z, 3, strength + N(0.05)); }
      s.add(w * h * 62 * amount, function () {
        var t = w * R(), z = R() < 0.3 ? 3.3 * Math.round(h * R() / 3.3) + N(0.1) : h * R(), u = (t + 0.4) % 3.1, v = ((z % 3.3) + 3.3) % 3.3;
        if (u > 0.8 && u < 2.3 && v > 0.95 && v < 2.45) { if (R() < 0.9) return; wall(t, z, 0.25, 0.15); } else wall(t, z, 0, bright);
      });
      s.add(w * h * 9 * amount, function () { var t = w * R(), k = Math.floor(R() * h / 3.3); if ((t + 0.4) % 3.1 > 0.6 && (t + 0.4) % 3.1 < 2.5) wall(t, 3.3 * k + 2.55 + 0.05 * R(), -0.55 * R(), bright + 0.15); });   // sunshades
      s.add(w * 45 * amount, function () { wall(w * R(), h + 0.95 * (R() < 0.5 ? 1 : R()), 0, bright + 0.15); });
      s.add(2 * deep * h * 26 * amount, function () { wall(R() < 0.5 ? 0 : w, R() < 0.3 ? 3.3 * Math.round(h * R() / 3.3) : h * R(), deep * R(), bright - 0.05); });
      if (balcony) s.add(w * h * 16 * amount, function () { var k = 1 + Math.floor(R() * (h / 3.3 - 1)), t = w * (0.15 + 0.7 * R()); if (R() < 0.45) wall(t, 3.3 * k, -1.3 * R(), bright); else wall(R() < 0.5 ? t : Math.round(t / 0.16) * 0.16, 3.3 * k + (R() < 0.4 ? 1 : R()), -1.3, bright + 0.2); });
      var tx = 1.6 + 2 * dice, ty = w * (0.2 + 0.6 * dice);
      s.add(520 * amount, function () { var a = R() * TAU, r = R() < 0.7 ? 0.75 : 0.75 * sqrt(R()); wall(ty + r * cos(a), h + 0.6 + (r < 0.75 ? 1.5 : 1.5 * R()), tx + r * sin(a), 0.2); });
    }
    function person(x, y, h) {
      var step = 0.16 + 0.12 * own();
      s.add(460 * amount, function () {
        var a = R() * TAU, u = R(), t;
        if (u < 0.15) { t = 2 * R() - 1; put(x + 0.11 * sqrt(1 - t * t) * cos(a), y + 0.12 * sqrt(1 - t * t) * sin(a), 0, 0.07 + h + 0.13 * t, 0, 0.6, true); }
        else if (u < 0.65) { t = R(); put(x + (0.17 + 0.07 * t) * cos(a), y + 0.13 * sin(a), 0, 0.2 + h * (0.48 + 0.37 * t), 0, 0.7, true); }
        else { t = R(); u = R() < 0.5 ? -1 : 1; put(x + 0.09 * u + 0.07 * cos(a), y + u * step * (1 - t) + 0.07 * sin(a), 0, 0.2 + h * 0.5 * t, 0, 0.4, true); }
      });
    }

    /* Electricity poles with sagging wires on the right */
    for (y = 14; y < LONG; y += 39.2) {
      s.line([11.6, y, 0], [11.6, y, 9.2], 340 * amount, 3, 0.55, 0.06); s.line([10.7, y, 8.8], [12.5, y, 8.8], 120 * amount, 3, 0.6, 0.04);
      [10.8, 11.3, 11.9, 12.4].forEach(function (x) { s.line([x, y, 8.9], [x, y + 39.2, 8.9], 360 * amount, 7, 0.8, 0.015, 0.55); });
    }
    /* A sign above the road: signs send the light straight back, so they are the brightest things in a scan */
    var paper = document.createElement('canvas'), pen, ink; paper.width = 320; paper.height = 80; pen = paper.getContext('2d');
    pen.font = '700 50px Inter, Arial, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText('LiDAR@IITK', 160, 42); ink = pen.getImageData(0, 0, 320, 80).data;
    s.add(26000 * amount, function () { var u = R(), v = R(), on = ink[4 * ((80 * (1 - v) | 0) * 320 + (320 * u | 0)) + 3] > 120, rim = v < 0.05 || v > 0.95 || u < 0.012 || u > 0.988; if (on || rim || R() < 0.12) put(-6.8 + 6.8 * u, 70, 0, 5.7 + 1.7 * v, 3, on || rim ? 1 : 0.05, true); });
    [-7.4, 7.4].forEach(function (x) { s.line([x, 70.2, 0], [x, 70.2, 7.6], 700 * amount, 3, 0.6, 0.08); });
    [7.2, 7.6].forEach(function (z) { s.line([-7.4, 70.2, z], [7.4, 70.2, z], 900 * amount, 3, 0.6, 0.04); });

    [[CAR, 6.9, 34, -1], [CAR, -6.9, 92, 1], [AUTO, -6.7, 101, 1], [CAR, 6.9, 150, -1], [CAR, 6.9, 156, -1]].forEach(function (v) { vehicle(s, v[0], v[1], v[2], v[3], 5200 * amount); });
    return s;
  }

  /* uScan: the scanner (x, metres driven, direction of its beam); uMove: place of a vehicle and how white it is, -1 for the street itself */
  var STREET = 'uniform vec3 uScan;uniform vec4 uMove;uniform float uSpace;' +
    'void main(){vec3 p=place();if(uMove.w<0.)p.y=mod(p.y-uScan.y+16.,196.)-16.;else p+=uMove.xyz;' +
    'vec2 d=p.xy-vec2(uScan.x,0.);float r=length(d),late=fract((uScan.z-atan(d.x,d.y))/6.28319),seen=p.y<0.?1.:clamp((92.-r)/52.,0.,1.);' +
    'if(uMove.w<0.&&RANDOM>.06+.94*seen){none();return;}' +
    'vec3 c=mix(paint(0,0.)*(.6+.8*aInfo.y),vec3(.78,.96,1.)*(.55+.6*aInfo.y),max(uMove.w,0.))*(.45+.55*seen);' +
    'put(p,c+exp(-late*8.)*exp(-r/34.)*vec3(.28,.5,.56),uSpace*(1.+.045*abs(p.x)));}';

  G.street = function (section, ui) {
    var canvas = document.createElement('canvas'), stage = Stage(canvas, STREET), small = PHONE.matches;
    canvas.setAttribute('aria-hidden', 'true');
    return begin(street(small ? 0.5 : 1)).then(function (s) { return drive(section, canvas, stage, s, small, ui); });
  };

  function drive(section, canvas, stage, s, small, ui) {
    var gl = stage.gl, box = section.querySelector('.drive-pic'), cloud = stage.cloud(s), complete = false, first = true, paused = false;
    var ref = small ? TALL : WIDE, way = 20, beam = 0, time = 0, yaw = 0, pitch = 0, yawTo = 0, pitchTo = 0, SPEED = 8.5, W, H, ratio;

    function model(m, dir, count, extra) {
      var v = Scene([-1.6, -6, 0, 3.2, 12, 3.4], function () { return 0; });
      vehicle(v, m, 0, 0, dir, count); if (extra) extra(v);
      while (!v.make(50)) { /* small enough to be made at once */ }
      return stage.cloud(v);
    }
    /* The lab's car carries a roof rack with the scanner and an antenna */
    var amount = small ? 0.6 : 1, lab = model(CAR, 1, 62000 * amount, function (v) {
      [-0.55, 0.15].forEach(function (y) { v.line([-0.62, y, 1.6], [0.62, y, 1.6], 700 * amount, 8, 0.9, 0.012); });
      [-0.6, 0.6].forEach(function (x) { v.line([x, -0.8, 1.6], [x, 0.4, 1.6], 600 * amount, 8, 0.9, 0.012); });
      v.add(5000 * amount, function () { var a = v.random() * TAU, z = v.random(); v.put(0.15 * cos(a), -0.2 + 0.15 * sin(a), 0, 1.62 + 0.42 * z, 8, z > 0.35 && z < 0.8 ? 1 : 0.5); });
      v.line([-0.45, 0.1, 1.6], [-0.45, 0.1, 2.15], 400 * amount, 8, 0.9, 0.006); v.add(700 * amount, function () { var a = v.random() * TAU, r = 0.1 * sqrt(v.random()); v.put(-0.45 + r * cos(a), 0.1 + r * sin(a), 0, 2.17, 8, 1); });
    });
    var car = model(CAR, -1, 9000 * amount), bus = model(BUS, -1, 17000 * amount), auto = model(AUTO, -1, 7000 * amount), ahead = model(AUTO, 1, 7000 * amount);
    /* Oncoming traffic: what, start, speed */
    var traffic = [[car, 60, 9], [auto, 104, 7], [bus, 176, 8], [car, 214, 9.5]];

    function step(dt) {
      W = box.clientWidth; H = box.clientHeight;
      if (!W) return false;
      if (!complete) { complete = s.make(10); cloud.more(); play.busy = !complete; }
      ratio = play.sharp(); stage.size(Math.max(1, Math.round(W * ratio)), Math.max(1, Math.round(H * ratio)));
      if (!paused) { time += dt; way = (way + SPEED * dt) % LONG; beam = (beam + dt * TAU * 0.55) % TAU; }
      yaw += (yawTo - yaw) * Math.min(1, dt * 3); pitch += (pitchTo - pitch) * Math.min(1, dt * 3);
      var share = play.share(s), u = stage.u, cam = camera([-LANE + 0.55 + 2.2 * yaw, -8.8, 4.3 - 2.4 * pitch], [0.03 - 0.6 * yaw, 1, -0.13 + 0.25 * pitch], ref, W, H);

      stage.begin(cam, 1.15 * ratio, 4.6 * ratio, 13);
      gl.uniform3f(u.uScan, -LANE, way, beam); gl.uniform1f(u.uSpace, 0.03 / sqrt(share));
      gl.uniform4f(u.uMove, 0, 0, 0, -1); stage.draw(cloud, Math.round(share * s.max));
      function show(a, x, y, white, dir) { gl.uniform4f(u.uMove, x, y, 0, white); stage.draw(a); }
      gl.uniform1f(u.uSpace, 0.0125);
      show(lab, -LANE, 0, 0.85);
      gl.uniform1f(u.uSpace, 0.022);
      show(ahead, -LANE - 0.3, 31 + 7 * sin(time * 0.23), 0.3);
      traffic.forEach(function (t) { show(t[0], LANE, ((t[1] - (SPEED + t[2]) * time) % 236 + 236) % 236 - 30, 0.3); });
      laser();
      stage.end(cam, { ratio: ratio, fog: [38, 150], edge: 2.4, glow: 0.24 });
      if (first) { first = false; section.classList.add('live'); ui.ready(); }
      return !(paused && complete && abs(yawTo - yaw) + abs(pitchTo - pitch) < 0.002);
    }
    /* The turning beam: where its rays meet the street and the house fronts */
    function laser() {
      for (var j = 0; j < 15; j++) for (var i = 0; i < 26; i++) {
        var up = (-25 + 2.5 * j) * Math.PI / 180, a = beam - i * 0.035, dx = sin(a) * cos(up), dy = cos(a) * cos(up), dz = sin(up), t = Math.min(60, dz < 0 ? -2 / dz : 99, dx ? (dx > 0 ? 12.8 + LANE : 12.8 - LANE) / abs(dx) : 99), k = Math.pow(1 - i / 26, 2) * Math.exp(-t / 26);
        stage.light(-LANE + dx * t, -0.2 + dy * t, 2 + dz * t, i ? 3 : 6, 0.5, 0.95, 1, 0.8 * k);
        if (!i) for (var q = 1; q < 12; q++) stage.light(-LANE + dx * t * q / 12, -0.2 + dy * t * q / 12, 2 + dz * t * q / 12, 2, 0.35, 0.85, 1, 0.28 * k);
      }
      stage.light(-LANE, -0.2, 1.95, 16, 0.7, 1, 1, 0.9);
    }

    section.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = box.getBoundingClientRect(); yawTo = 0.32 * ((e.clientX - r.left) / r.width - 0.6); pitchTo = 0.3 * ((e.clientY - r.top) / r.height - 0.5); play.wake();
    });
    section.addEventListener('pointerleave', function () { yawTo = pitchTo = 0; play.wake(); });
    canvas.addEventListener('webglcontextlost', function () { section.classList.remove('live'); canvas.remove(); ui.lost(); });
    box.append(canvas);
    var play = player(box, step);
    return section.scan = { pause: function (on) { paused = on; play.wake(); }, state: function () { return { way: way, level: play.level, ratio: ratio, points: s.n, of: s.max, complete: complete, paused: paused, yaw: yaw }; }, set: function (y, t, b) { way = y; time = t; beam = b; play.wake(); } };
  }
})();
