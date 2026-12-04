/** Shared by every vertex shader that places something by function index. */
export const COMMON = /* glsl */ `
  uniform sampler2D uState;
  uniform sampler2D uPlace;
  uniform sampler2D uRamp;
  uniform int uStateW;
  uniform float uMorph, uRowA, uRowB, uRowMix, uTime, uPx, uProj, uDark;
  uniform vec3 uBox;

  ivec2 cell(float i) { int k = int(i + 0.5); return ivec2(k % uStateW, k / uStateW); }
  vec4 stateOf(float i) { return texelFetch(uState, cell(i), 0); }
  vec4 placeOf(float i) { return texelFetch(uPlace, cell(i), 0); }

  vec3 rampAt(float t) {
    vec3 a = texture2D(uRamp, vec2(t, uRowA)).rgb;
    vec3 b = texture2D(uRamp, vec2(t, uRowB)).rgb;
    vec3 c = pow(mix(a, b, uRowMix), vec3(2.2));
    // additive light desaturates as it piles up, so start slightly richer
    return max(vec3(0.0), mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.62));
  }
  float churnOf(vec4 p) { return floor(p.w) / 255.0; }
  float centralOf(vec4 p) { return fract(p.w); }
  vec3 riskPos(vec4 p, vec4 s) {
    return (vec3(1.0 - s.b, centralOf(p), churnOf(p)) - 0.5) * 2.0 * uBox;
  }
  float ease() { return uMorph * uMorph * (3.0 - 2.0 * uMorph); }
  vec3 starPos(float i) {
    vec4 p = placeOf(i);
    return mix(p.xyz, riskPos(p, stateOf(i)), ease());
  }
`;

/* ------------------------------------------------------------------ lines of code */
export const DUST_VERT = /* glsl */ `
  ${COMMON}
  attribute float aFn;
  attribute float aSeed;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec4 s = stateOf(aFn);
    vec4 p = placeOf(aFn);
    float m = ease();
    // each grain leaves on its own schedule, so the galaxy streams rather than slides
    float k = clamp(m * 1.5 - aSeed * 0.5, 0.0, 1.0);
    vec3 off = position - p.xyz;
    vec3 pos = mix(position, riskPos(p, s) + off * 0.22, k);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    float lum = min(s.g, 2.2);
    float twinkle = 0.88 + 0.12 * sin(uTime * (0.4 + aSeed) + aSeed * 40.0);
    float size = (0.17 + aSeed * aSeed * 0.34) * uProj / -mv.z;
    float cover = min(1.0, size * size);
    gl_PointSize = clamp(size, 1.0, 3.6 * uPx);
    vColor = rampAt(s.r) * (0.032 + lum * 0.27) * twinkle * mix(0.55, 1.0, cover);
    float near = smoothstep(3.0, 16.0, -mv.z);
    vA = s.a * near * mix(1.0, 0.4, m);
  }
`;
export const DUST_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * vA * (1.0 - d), 1.0);
  }
`;

/* ----------------------------------------------------------------------- functions */
export const STAR_VERT = /* glsl */ `
  ${COMMON}
  attribute float aFn;
  attribute float aAgent;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vLum, vVis, vDark, vRisk, vAgent, vPix;
  uniform float uSelected, uHovered;
  void main() {
    vec4 s = stateOf(aFn);
    vec4 p = placeOf(aFn);
    vec3 pos = mix(p.xyz, riskPos(p, s), ease());
    float c = centralOf(p);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float emph = max(step(abs(aFn - uSelected), 0.1), 0.7 * step(abs(aFn - uHovered), 0.1));
    float radius = 0.20 + 0.62 * pow(c, 3.0) + aAgent * 0.42;
    float px = radius * uProj / -mv.z;
    px = clamp(px, 0.95 * uPx, 19.0 * uPx) * (1.0 + emph * 0.35) * mix(1.0, 0.85, ease());
    vec4 clip = projectionMatrix * mv;
    float quad = px * 6.0;
    vec2 res = vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.0);
    clip.xy += position.xy * quad * 2.0 / uProj * projectionMatrix[1][1] * res * clip.w * 0.5;
    gl_Position = clip;
    vUv = position.xy;
    vColor = rampAt(s.r);
    vLum = s.g;
    vVis = s.a;
    vDark = uDark * (1.0 - smoothstep(0.10, 0.24, s.b));
    vRisk = (1.0 - s.b) * c * churnOf(p);
    vAgent = aAgent;
    vPix = px / uPx;
  }
`;
export const STAR_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vLum, vVis, vDark, vRisk, vAgent, vPix;
  uniform float uTime;
  void main() {
    float d = length(vUv);
    if (d > 1.0 || vVis < 0.004) discard;
    float lum = vLum;

    // a lit star: hard core, short corona
    float core = exp(-d * d * 90.0);
    float halo = exp(-d * 9.0) * 0.16;
    float detail = smoothstep(2.0, 9.0, vPix);
    float spike = exp(-abs(vUv.x) * 70.0) * exp(-abs(vUv.y) * 5.0) + exp(-abs(vUv.y) * 70.0) * exp(-abs(vUv.x) * 5.0);
    vec3 hot = mix(vColor, vec3(1.0), 0.45 * smoothstep(0.5, 1.0, lum));
    vec3 col = hot * core * (0.22 + lum * 1.9) + vColor * halo * lum * 0.8;
    // seen close, a star is large: hold its total light back so clusters keep their colour
    col *= mix(1.0, 0.5, smoothstep(5.0, 17.0, vPix));
    col += vColor * spike * 0.35 * detail * smoothstep(0.45, 1.0, lum);

    // a dark star: an absence with an ember rim, brighter the more depends on it
    float R = 0.17;
    float disc = 1.0 - smoothstep(R * 0.86, R, d);
    float rim = exp(-pow((d - R) / 0.03, 2.0)) + 0.35 * exp(-pow((d - R) / 0.09, 2.0));
    float pulse = mix(1.0, 0.55 + 0.45 * sin(uTime * 3.1), vAgent);
    float heat = smoothstep(0.22, 0.85, vRisk) * 0.95 + vAgent * 1.15;
    vec3 ember = vec3(1.0, 0.24, 0.07);
    vec3 dark = ember * rim * heat * pulse * 1.15 + ember * core * 0.10;
    float occl = disc * 0.94 * smoothstep(0.1, 0.5, vRisk + vAgent) * vDark;

    col = mix(col, dark, vDark) * vVis;
    gl_FragColor = vec4(col, occl * vVis);
  }
`;

/* -------------------------------------------------------------- interstellar gas */
export const GAS_VERT = /* glsl */ `
  varying vec3 vW;
  varying vec3 vView;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vView = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const GAS_FRAG = /* glsl */ `
  varying vec3 vW;
  varying vec3 vView;
  uniform sampler2D uField;
  uniform float uExtent, uTime, uMorph, uLayer, uGain;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, v = 0.0;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = vW.xz;
    float r = length(p);
    // wind the noise around the core so filaments follow the arms
    float w = -2.6 * log(1.0 + r * 0.06);
    mat2 rot = mat2(cos(w), -sin(w), sin(w), cos(w));
    vec2 q = rot * p;
    float warp = fbm(q * 0.035 + uLayer * 7.0 + uTime * 0.004);
    float n = fbm(q * 0.10 + warp * 1.8 + uLayer * 3.0);
    vec2 uv = p / uExtent * 0.5 + 0.5 + (warp - 0.5) * 0.02;
    vec4 f = texture2D(uField, uv);
    vec3 lit = pow(f.rgb, vec3(1.7));
    lit = max(vec3(0.0), mix(vec3(dot(lit, vec3(0.333))), lit, 2.3));
    float fil = smoothstep(0.28, 0.85, n);
    float lane = smoothstep(0.62, 0.40, fbm(q * 0.06 + 11.0 + warp));
    vec3 col = lit * (0.05 + 0.9 * fil) * mix(0.35, 1.0, lane);
    float core = exp(-r * r / 260.0);
    col += lit * core * 0.22;
    float graze = smoothstep(0.02, 0.35, abs(vView.y));
    float edge = 1.0 - smoothstep(0.8, 1.0, r / uExtent);
    gl_FragColor = vec4(col * uGain * graze * edge * (1.0 - uMorph), 1.0);
  }
`;

/* ------------------------------------------------------------------- call paths */
export const EDGE_VERT = /* glsl */ `
  ${COMMON}
  attribute float aA, aB, aT, aCon;
  uniform float uBend, uFocusCon;
  varying float vT, vAlpha;
  varying vec3 vColor;
  void main() {
    vec3 a = starPos(aA), b = starPos(aB);
    vec4 sa = stateOf(aA), sb = stateOf(aB);
    vec3 mid = (a + b) * 0.5 + vec3(0.0, length(b - a) * uBend, 0.0);
    vec3 pos = mix(mix(a, mid, aT), mix(mid, b, aT), aT);
    vT = aT;
    vAlpha = min(sa.a, sb.a) * (uFocusCon < 0.0 ? 1.0 : step(abs(aCon - uFocusCon), 0.1));
    vColor = mix(rampAt(max(sa.r, 0.3)), rampAt(max(sb.r, 0.3)), aT);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;
export const EDGE_FRAG = /* glsl */ `
  varying float vT, vAlpha;
  varying vec3 vColor;
  uniform float uTime, uOpacity, uFlow, uReveal;
  void main() {
    float f = fract(vT * 1.0 - uTime * 0.45);
    float pulse = uFlow * smoothstep(0.82, 1.0, f) * 2.6;
    float shown = step(vT, uReveal);
    gl_FragColor = vec4(vColor * (uOpacity + pulse * uOpacity * 2.0) * vAlpha * shown, 1.0);
  }
`;

/* ------------------------------------------------------------------ ignition ring */
export const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
export const RING_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uAge;
  void main() {
    float d = length(vUv);
    float x = (d - 0.94) / 0.05;
    float ring = exp(-x * x) + 0.18 * smoothstep(0.2, 0.94, d) * step(d, 0.94);
    float fade = exp(-uAge * 1.5) * smoothstep(0.0, 0.08, uAge);
    gl_FragColor = vec4(vec3(1.0, 0.9, 0.76) * ring * fade * 0.9, 1.0);
  }
`;

/* ------------------------------------------------------------ distant background */
export const SKY_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uPx;
  varying float vB;
  void main() {
    vB = 0.10 + 0.5 * pow(aSeed, 6.0);
    gl_PointSize = (0.8 + 0.9 * pow(aSeed, 8.0)) * uPx;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const SKY_FRAG = /* glsl */ `
  varying float vB;
  void main() { gl_FragColor = vec4(vec3(0.86, 0.9, 1.0) * vB, 1.0); }
`;

/* ---------------------------------------------------------- gravitational lensing */
export const LENS_COUNT = 7;
export const LENS_FRAG = /* glsl */ `
  uniform vec4 uLens[${LENS_COUNT}]; // xy screen uv, z Einstein radius (in heights), w strength
  uniform float uAspect;

  void mainUv(inout vec2 uv) {
    vec2 shift = vec2(0.0);
    for (int i = 0; i < ${LENS_COUNT}; i++) {
      vec4 l = uLens[i];
      if (l.w < 0.002) continue;
      vec2 d = uv - l.xy;
      d.x *= uAspect;
      float r = length(d);
      float e = l.z;
      if (r > e * 5.0) continue;
      // point-mass deflection, softened inside the shadow and tapered at the edge
      float defl = e * e / max(r, e * 0.28);
      defl *= 1.0 - smoothstep(e * 2.4, e * 5.0, r);
      vec2 dir = d / max(r, 1e-4);
      dir.x /= uAspect;
      shift -= dir * defl * l.w;
    }
    uv = clamp(uv + shift, vec2(0.0), vec2(1.0));
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 col = inputColor.rgb;
    vec2 s = vUv;
    for (int i = 0; i < ${LENS_COUNT}; i++) {
      vec4 l = uLens[i];
      if (l.w < 0.002) continue;
      vec2 d = s - l.xy;
      d.x *= uAspect;
      float r = length(d) / l.z;
      if (r > 3.0) continue;
      float shadow = 1.0 - smoothstep(0.50, 0.86, r);
      col *= 1.0 - shadow * 0.96 * l.w;
      float x = (r - 0.98) / 0.10;
      float ring = exp(-x * x);
      // light piles up at the Einstein radius: brighten what is already there
      col += (col * 1.6 + vec3(0.030, 0.026, 0.024)) * ring * l.w;
    }
    outputColor = vec4(col, inputColor.a);
  }
`;
