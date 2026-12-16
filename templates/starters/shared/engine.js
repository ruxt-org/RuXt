/* A small WebGL2 engine: matrices, shapes, light and shadow. Included by the starter templates; see lib/starter-cards.js. */
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => location.reload());

  // column-major 4x4
  const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const mul2 = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const mul = (...m) => m.reduce(mul2);
  const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const S = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const RX = (a) => [1, 0, 0, 0, 0, cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1];
  const RY = (a) => [cos(a), 0, -sin(a), 0, 0, 1, 0, 0, sin(a), 0, cos(a), 0, 0, 0, 0, 1];
  const RZ = (a) => [cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const at = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function lookAt(eye, to, up = [0, 1, 0]) {
    const z = norm(sub(eye, to)), x = norm(cross(up, z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]), -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]), -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1];
  }

  // ---------- shapes: {p, n, t, i} ----------
  const shape = () => ({ p: [], n: [], t: [], i: [] });
  function add(to, from, m = null) {
    const base = to.p.length / 3;
    for (let k = 0; k < from.p.length; k += 3) {
      const p = from.p.slice(k, k + 3), n = from.n.slice(k, k + 3);
      if (m) { to.p.push(...at(m, p)); const o = at(m, [0, 0, 0]); to.n.push(...norm(sub(at(m, n), o))); } else { to.p.push(...p); to.n.push(...n); }
    }
    for (const v of from.t) to.t.push(v);
    for (const v of from.i) to.i.push(v + base);
    return to;
  }
  const join = (...list) => list.reduce((out, g) => add(out, g), shape());
  function surf(fn, nu, nv) {  // any smooth surface from fn(u, v)
    const g = shape(), e = 1e-3;
    for (let j = 0; j <= nv; j += 1) for (let i = 0; i <= nu; i += 1) {
      const u = i / nu, v = j / nv, v0 = clamp(v, 2e-3, 1 - 2e-3);
      g.p.push(...fn(u, v));
      g.n.push(...norm(cross(sub(fn(u + e, v0), fn(u - e, v0)), sub(fn(u, min(1, v0 + e)), fn(u, max(0, v0 - e))))));
      g.t.push(u, v);
      if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; g.i.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    return g;
  }
  const ball = (r, nu = 20, nv = 14) => surf((u, v) => [r * sin(v * PI) * sin(u * TAU), -r * cos(v * PI), r * sin(v * PI) * cos(u * TAU)], nu, nv);
  function rounded(points, r, steps = 5) {  // round the corners of an open profile
    const out = [points[0]];
    for (let k = 1; k < points.length - 1; k += 1) {
      const [a, b, c] = [points[k - 1], points[k], points[k + 1]], la = hypot(a[0] - b[0], a[1] - b[1]), lc = hypot(c[0] - b[0], c[1] - b[1]), d = min(r, la * .45, lc * .45);
      const s = [b[0] + (a[0] - b[0]) / la * d, b[1] + (a[1] - b[1]) / la * d], f = [b[0] + (c[0] - b[0]) / lc * d, b[1] + (c[1] - b[1]) / lc * d];
      for (let q = 0; q <= steps; q += 1) { const t = q / steps; out.push([(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * b[0] + t * t * f[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * b[1] + t * t * f[1]]); }
    }
    out.push(points[points.length - 1]);
    return out;
  }
  function lathe(pts, a0 = 0, a1 = TAU, nu = 72) {
    const g = shape(), m = pts.length;
    for (let j = 0; j < m; j += 1) {
      const a = pts[max(0, j - 1)], b = pts[min(m - 1, j + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      for (let i = 0; i <= nu; i += 1) {
        const th = mix(a0, a1, i / nu), s = sin(th), c = cos(th);
        g.p.push(pts[j][0] * s, pts[j][1], pts[j][0] * c); g.n.push(nr * s, ny, nr * c); g.t.push(i / nu, j / (m - 1));
        if (i < nu && j < m - 1) { const q = j * (nu + 1) + i, w = q + nu + 1; g.i.push(q, q + 1, w, w, q + 1, w + 1); }
      }
    }
    return g;
  }
  function slab(poly, depth, bevel = .012, hub = null) {  // a flat outline with thickness, filled from its hub
    const g = shape(), n = poly.length, c = hub || poly.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = min(...xs), y0 = min(...ys), w = max(...xs) - x0, h = max(...ys) - y0;
    const uv = (p) => [(p[0] - x0) / w, (p[1] - y0) / h], inset = (p) => { const l = hypot(p[0] - c[0], p[1] - c[1]) || 1; return [p[0] - (p[0] - c[0]) / l * bevel, p[1] - (p[1] - c[1]) / l * bevel]; };
    for (const s of [1, -1]) {
      const base = g.p.length / 3;
      g.p.push(c[0], c[1], s * depth / 2); g.n.push(0, 0, s); g.t.push(...uv(c));
      poly.forEach((p) => { const q = inset(p); g.p.push(q[0], q[1], s * depth / 2); g.n.push(0, 0, s); g.t.push(...uv(q)); });
      for (let k = 0; k < n; k += 1) g.i.push(base, base + 1 + k, base + 1 + (k + 1) % n);
    }
    const rows = [[1, 1, .8], [0, .45, .25], [0, -.45, -.25], [1, -1, -.8]];
    for (let k = 0; k < n; k += 1) {
      const p = poly[k], q = poly[(k + 1) % n], l = hypot(q[0] - p[0], q[1] - p[1]) || 1; let nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l;
      if (nx * ((p[0] + q[0]) / 2 - c[0]) + ny * ((p[1] + q[1]) / 2 - c[1]) < 0) { nx = -nx; ny = -ny; }
      const base = g.p.length / 3;
      for (const [ins, z, nz] of rows) for (const v of [p, q]) { const e = ins ? inset(v) : v; g.p.push(e[0], e[1], z * depth / 2); g.n.push(...norm([nx, ny, nz])); g.t.push(...uv(e)); }
      for (let r = 0; r < 3; r += 1) g.i.push(base + r * 2, base + r * 2 + 1, base + r * 2 + 2, base + r * 2 + 2, base + r * 2 + 1, base + r * 2 + 3);
    }
    return g;
  }
  function boxOutline(w, h, r, steps = 6) {
    const out = [];
    for (const [cx, cy, a] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, PI / 2], [-w / 2 + r, -h / 2 + r, PI], [w / 2 - r, -h / 2 + r, PI * 1.5]])
      for (let k = 0; k <= steps; k += 1) out.push([cx + r * cos(a + k / steps * PI / 2), cy + r * sin(a + k / steps * PI / 2)]);
    return out;
  }
  const around = (n, fn) => Array.from({ length: n }, (_, k) => { const a = k / n * TAU, r = fn(a); return [r * cos(a), r * sin(a)]; });
  const scallops = (r, bumps, deep) => around(bumps * 10, (a) => r + deep * sqrt(abs(sin(a * bumps / 2))));
  const heartOutline = (s) => Array.from({ length: 40 }, (_, k) => { const t = k / 40 * TAU; return [s * 16 * sin(t) ** 3 / 16, s * (13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t) + 2) / 16]; });
  function tube(points, r, nu = 8) {
    const g = shape();
    points.forEach((p, j) => {
      const d = norm(sub(points[min(points.length - 1, j + 1)], points[max(0, j - 1)])), x = norm(cross(abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0], d)), y = cross(d, x);
      for (let i = 0; i <= nu; i += 1) {
        const a = i / nu * TAU, n = [0, 1, 2].map((q) => x[q] * cos(a) + y[q] * sin(a));
        g.p.push(...p.map((v, q) => v + n[q] * r)); g.n.push(...n); g.t.push(i / nu, j / (points.length - 1));
        if (i < nu && j < points.length - 1) { const q = j * (nu + 1) + i, w = q + nu + 1; g.i.push(q, q + 1, w, w, q + 1, w + 1); }
      }
    });
    return g;
  }
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ---------- GPU ----------
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    ["aP", "aN", "aT"].forEach((name, k) => gl.bindAttribLocation(p, k, name));
    gl.linkProgram(p);
    const u = {};
    for (let k = 0; k < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); k += 1) { const name = gl.getActiveUniform(p, k).name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  function mesh(g, live = false) {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), n = g.p.length / 3, v = new Float32Array(n * 8);
    for (let k = 0; k < n; k += 1) { v.set([g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2], g.n[k * 3], g.n[k * 3 + 1], g.n[k * 3 + 2], g.t[k * 2], g.t[k * 2 + 1]], k * 8); }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, live ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([loc, size, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off); });
    gl.bindVertexArray(null);
    return { vao, vb, n: g.i.length, v };
  }
  const NOISE = `
    float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
  const SHARED = `
    uniform vec3 uBg; uniform vec2 uRes;
    vec3 backdrop(){ vec2 q = gl_FragCoord.xy / uRes - vec2(.5, .56); return uBg * mix(1.14, .72, smoothstep(.05, .85, length(q * vec2(1., .92)))); }
    vec3 finish(vec3 c){ float m = max(c.r, max(c.g, c.b)); if (m > .74) { float k = .74 + .26 * (1. - exp(-(m - .74) / .42)); c = mix(c * k / m, vec3(k), smoothstep(1., 3.2, m) * .55); }
      
      c = pow(max(c, 0.), vec3(1. / 2.2)); return c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }`;
  const solid = program(`
    layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT;
    uniform mat4 uM, uVP, uSVP; out vec3 vW, vN, vL; out vec2 vT; out vec4 vS;
    void main(){ vec4 w = uM * vec4(aP, 1.); vW = w.xyz; vN = mat3(uM) * aN; vL = aP; vT = aT; vS = uSVP * vec4(w.xyz + normalize(vN + 1e-6) * .025, 1.); gl_Position = uVP * w; }`, `
    precision highp sampler2DShadow;
    in vec3 vW, vN, vL; in vec2 vT; in vec4 vS; out vec4 o;
    uniform vec3 uCam, uCol, uCol2, uSunD, uSunC, uSky, uGnd, uPtC; uniform vec4 uPt[6], uOcc, uBlob[2];
    uniform float uRough, uCoat, uWrap, uBump, uFreq, uStripe, uGlow, uTexOn, uFloor, uMetal, uPores, uNear; uniform sampler2D uTex; uniform sampler2DShadow uSh;
    ${NOISE} ${SHARED}
    float shadow(){ vec3 s = vS.xyz / vS.w * .5 + .5; if (any(lessThan(s, vec3(0.))) || any(greaterThan(s, vec3(1.)))) return 1.;
      float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283, sum = 0., wide = uFloor > .5 ? .0060 : .0030;
      for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + .5) / 16.), t = float(i) * 2.39996 + a; sum += texture(uSh, vec3(s.xy + vec2(cos(t), sin(t)) * r * wide, s.z - .0016)); }
      return mix(sum / 16., 1., smoothstep(.40, .49, max(abs(s.x - .5), abs(s.y - .5)))); }
    vec3 studio(vec3 r){  // two soft boxes and a horizon, for reflections
      vec3 c = mix(uGnd, uSky * 1.25, smoothstep(-.35, .6, r.y));
      vec3 b = normalize(vec3(-.62, .62, .48)); float u = dot(r, normalize(cross(vec3(0., 1., 0.), b))), v = r.y - b.y;
      c += uSunC * 2.6 * smoothstep(.34, .26, abs(u)) * smoothstep(.30, .22, abs(v)) * step(0., dot(r, b));
      c += uSunC * 1.1 * smoothstep(.16, .08, abs(r.x - .72)) * smoothstep(.55, .3, abs(r.y - .3)) * step(0., r.z);
      return c; }
    float ggx(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.1416 * d * d); }
    void main(){
      vec3 V = normalize(uCam - vW), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
      vec3 c = uCol;
      if (uTexOn > .5) { vec3 t = texture(uTex, vT).rgb; c = pow(t, vec3(2.2)); }
      if (uStripe > .5) c = mix(uCol, uCol2, smoothstep(.46, .5, abs(fract(vT.x * 2. + vT.y * 2.6) - .5) * 2. * .98));
      if (uBump > 0.) { vec3 q = vL * uFreq; float n = noise(q) + .5 * noise(q * 2.3), e = .08;
        vec3 g = vec3(noise(q + vec3(e,0,0)) + .5 * noise((q + vec3(e,0,0)) * 2.3), noise(q + vec3(0,e,0)) + .5 * noise((q + vec3(0,e,0)) * 2.3), noise(q + vec3(0,0,e)) + .5 * noise((q + vec3(0,0,e)) * 2.3)) - n;
        N = normalize(N - uBump * (g - dot(g, N) * N) / e);
        if (uPores > 0.) c *= mix(1., .62 + .6 * smoothstep(.35, .95, n), uPores); }
      float sh = shadow(), nl = dot(N, uSunD), nv = max(dot(N, V), .02);
      vec3 dif = uSunC * clamp((nl + uWrap) / (1. + uWrap), 0., 1.) * mix(sh, 1., uWrap * .25) + mix(uGnd, uSky, N.y * .5 + .5);
      vec3 H = normalize(V + uSunD); float a = max(uRough * uRough, .02), fr = .04 + .96 * pow(1. - nv, 5.);
      vec3 spec = uSunC * min(ggx(max(dot(N, H), 0.), a), 14.) * .045 * max(nl, 0.) * sh;
      vec3 refl = studio(reflect(-V, N)) * mix(fr, 1., uMetal) * uCoat * mix(.45, 1., sh);
      vec3 pd = vec3(0.), ps = vec3(0.);
      for (int i = 0; i < 6; i++) { if (uPt[i].w <= 0.) continue;
        vec3 L = uPt[i].xyz - vW; float d2 = dot(L, L), d = sqrt(d2); L /= d; float k = uPt[i].w / (d2 + .16);
        if (vW.y < uOcc.z - .02) { vec3 hit = vW + L * ((uOcc.z - vW.y) / max(L.y, .02)); k *= mix(.06, 1., smoothstep(uOcc.w - .5, uOcc.w + .75, length(hit.xz - uOcc.xy))); }
        float w = dot(N, L); pd += uPtC * k * clamp((w + uWrap) / (1. + uWrap), 0., 1.);
        ps += uPtC * k * min(ggx(max(dot(N, normalize(V + L)), 0.), a), 14.) * .05 * max(w, 0.); }
      if (uFloor > .5) {
        float ao = 1.; for (int i = 0; i < 2; i++) ao *= 1. - uBlob[i].w * smoothstep(1., 0., length(vW.xz - uBlob[i].xy) / max(uBlob[i].z, .01));
        vec3 b = backdrop(); float far = smoothstep(15., 6., length(vW.xz));
        vec3 warm = mix(vec3(1.), b / max(b.r, max(b.g, b.b)), .7); o = vec4(finish(b * mix(vec3(1.), mix(.64 * warm, vec3(1.), sh) * mix(warm, vec3(1.), ao) * ao, far) + uCol * pd * .75 * far), 1.); return; }
      vec3 body = c * (dif + pd * uNear) * (1. - uMetal);
      vec3 tint = mix(vec3(1.), c, uMetal);
      vec3 r = body + (refl + (spec + ps) * (uCoat * 1.6 + .15)) * tint + c * dif * uMetal * .35;
      r += uGlow * pow(vT.y, 3.) * uCol2 * vec3(1., .62, .25);
      o = vec4(finish(r), 1.);
    }`);
  const depth = program(`layout(location=0) in vec3 aP; uniform mat4 uM, uSVP; void main(){ gl_Position = uSVP * uM * vec4(aP, 1.); }`, `void main(){}`);
  const back = program(`void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, .99999, 1.); }`, `out vec4 o; ${SHARED} void main(){ o = vec4(finish(backdrop()), 1.); }`);
  const sprite = program(`uniform mat4 uV, uP; uniform vec3 uC; uniform vec2 uS; out vec2 q;
    void main(){ q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vec4 c = uV * vec4(uC, 1.); c.xy += q * uS; gl_Position = uP * c; }`, `
    in vec2 q; out vec4 o; uniform float uKind, uTime, uA; uniform vec3 uTint; ${NOISE}
    void main(){
      if (uKind < .5) {  // flame
        vec2 p = vec2(q.x, q.y * .5 + .5); float sway = (noise(vec3(p.y * 2.2 - uTime * 2.1, uTime * .7, uTint.x * 9.)) - .5) * .7 * p.y * p.y; p.x += sway;
        float w = .50 * pow(max(p.y, 0.), .45) * pow(max(1. - p.y, 0.), .72) * 1.55, d = abs(p.x) / max(w, .001), m = smoothstep(1., .55, d) * step(.01, p.y);
        float core = smoothstep(.85, .1, d) * smoothstep(1., .25, p.y);
        vec3 c = mix(vec3(1., .50, .08), vec3(1., .84, .40), core); c = mix(c, vec3(1., .97, .82), core * core); c = mix(vec3(.25, .42, 1.), c, smoothstep(.0, .2, p.y));
        float a = m * smoothstep(0., .1, p.y) * uA; o = vec4(c * a, a * .9); }
      else if (uKind < 1.5) { float d = length(q); float a = exp(-d * d * 4.2) * smoothstep(1., .5, d) * uA; o = vec4(uTint * a, 0.); }
      else { float d = length(q); float a = smoothstep(1., .0, d) * uA * (.6 + .6 * noise(vec3(q * 2., uTime + uTint.x * 20.))); o = vec4(vec3(.85, .82, .86) * a * .5, a * .5); }
    }`);

  const coarse = matchMedia("(pointer: coarse)").matches, SIZE = coarse ? 1536 : 2048;
  const shadowTex = gl.createTexture(), shadowBuf = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SIZE, SIZE);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuf);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic"), emptyVao = gl.createVertexArray();

  function picture(w, h, draw) {  // a canvas used as a texture
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"), tex = gl.createTexture();
    return { tex, draw() {
      x.clearRect(0, 0, w, h); x.save(); draw(x, w, h); x.restore();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    } };
  }

