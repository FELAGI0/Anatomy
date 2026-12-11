// GLSL for the anatomy material.
// Attributes: _SID (instance id), _TIS (tissue id).
// Lighting is done in view space with three hand-placed directions: no scene lights needed.

export const anatomyVertex = /* glsl */ `
attribute float _sid;
attribute float _tis;

varying float vSid;
varying float vTis;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorld;

void main() {
  vSid = _sid;
  vTis = _tis;

  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;

  vec4 view = viewMatrix * world;
  vViewPos = view.xyz;

  vNormalV = normalize(normalMatrix * normal);

  gl_Position = projectionMatrix * view;
}
`;

export const anatomyFragment = /* glsl */ `
precision highp float;

uniform sampler2D uTissueTex;
uniform float uTissueCount;

uniform float uSelSid;
uniform float uHoverSid;
uniform vec3 uAccent;

uniform float uIsolate;   // 0 = off, 1 = isolate selection
uniform float uXray;      // 0 = solid, 1 = ghost
uniform float uOpacity;

uniform vec3 uBg;
uniform vec3 uKeyDir;
uniform vec3 uFillDir;
uniform vec3 uRimDir;

uniform vec3 uClipN;
uniform float uClipD;
uniform float uClipOn;

varying float vSid;
varying float vTis;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorld;

float hash11(float p) {
  return fract(sin(p * 127.1) * 43758.5453123);
}

void main() {
  if (uClipOn > 0.5) {
    if (dot(vWorld, uClipN) - uClipD > 0.0) discard;
  }

  bool isSel = abs(vSid - uSelSid) < 0.5;
  bool isHover = abs(vSid - uHoverSid) < 0.5;

  // tissue ids start at 1, texels at 0
  vec3 base = texture2D(uTissueTex, vec2((vTis - 0.5) / uTissueCount, 0.5)).rgb;

  // a whisper of per-structure variation so neighbouring bones read as separate
  base *= 0.92 + 0.16 * hash11(vSid * 1.7 + 3.1);

  vec3 n = normalize(vNormalV);
  if (!gl_FrontFacing) n = -n;

  float key = max(dot(n, uKeyDir), 0.0);
  float fill = max(dot(n, uFillDir), 0.0);
  float rim = max(dot(n, uRimDir), 0.0);
  float hemi = 0.5 + 0.5 * n.y;

  vec3 col = base * (0.30 + 0.62 * key + 0.20 * fill + 0.16 * hemi);
  col += vec3(0.55, 0.72, 0.95) * pow(rim, 3.0) * 0.18;

  vec3 V = normalize(-vViewPos);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 2.8);

  if (isSel) {
    col = mix(col, uAccent, 0.5) * 1.18;
    col += fres * 0.35;
  } else if (isHover) {
    col = mix(col, uAccent, 0.16) * 1.05;
  }

  float alpha = uOpacity;

  if (uXray > 0.5) {
    float f = pow(1.0 - max(dot(n, V), 0.0), 1.5);
    if (uIsolate > 0.5) {
      if (!isSel) discard;
      col = mix(col, uAccent, 0.55);
      alpha = 0.85;
    } else {
      col = mix(uBg, base, 0.16 + 0.42 * f);
      col += vec3(0.6, 0.8, 1.0) * f * 0.25;
      alpha = 0.10 + 0.42 * f;
    }
  } else if (uIsolate > 0.5 && !isSel) {
    col = mix(uBg, base, 0.14);
    alpha = 0.30;
  }

  gl_FragColor = vec4(col, alpha);
}
`;

export const pickVertex = /* glsl */ `
attribute float _sid;
varying float vSid;
void main() {
  vSid = _sid;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const pickFragment = /* glsl */ `
precision highp float;
varying float vSid;
void main() {
  float id = vSid + 1.0;
  float r = mod(id, 256.0);
  float g = mod(floor(id / 256.0), 256.0);
  float b = floor(id / 65536.0);
  gl_FragColor = vec4(r, g, b, 255.0) / 255.0;
}
`;
