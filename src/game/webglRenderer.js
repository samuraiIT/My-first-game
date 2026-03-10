import { RENDER } from "./constants.js";

const VERTEX_SHADER = `
attribute vec3 a_position;
attribute vec3 a_color;
attribute float a_material;
attribute float a_face;
uniform mat4 u_projection;
uniform mat4 u_view;
varying vec3 v_color;
varying vec3 v_worldPos;
varying float v_material;
varying float v_face;

void main() {
  gl_Position = u_projection * u_view * vec4(a_position, 1.0);
  v_color = a_color;
  v_worldPos = a_position;
  v_material = a_material;
  v_face = a_face;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 v_color;
varying vec3 v_worldPos;
varying float v_material;
varying float v_face;
uniform vec3 u_cameraPos;
uniform vec3 u_fogColor;
uniform vec2 u_fogRange;
uniform float u_exposure;
uniform float u_daylight;
uniform vec2 u_resolution;
uniform float u_vignetteStrength;
uniform float u_textureNoise;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm2(vec2 p) {
  float value = 0.0;
  float amp = 0.56;
  float freq = 1.0;
  for (int i = 0; i < 4; i++) {
    value += noise2(p * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return value;
}

float isMat(float id) {
  return 1.0 - step(0.5, abs(v_material - id));
}

vec2 faceUv() {
  if (v_face < 1.5) return v_worldPos.xz;
  if (v_face < 3.5) return v_worldPos.zy;
  return v_worldPos.xy;
}

void main() {
  vec3 color = v_color;
  vec2 uvw = faceUv();
  float ns = clamp(u_textureNoise, 0.0, 1.0);
  float distToCam = distance(v_worldPos, u_cameraPos);
  float detailFade = 1.0 - smoothstep(10.0, 72.0, distToCam);
  float nsNear = ns * detailFade;

  vec3 cell = floor(v_worldPos * 1.7 + vec3(v_face * 0.07));
  float texNoise = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float texFactor = mix(1.0 - 0.03 * nsNear, 1.0 + 0.03 * nsNear, texNoise);
  color *= texFactor;
  float detail = noise2(uvw * 2.25);
  float macro = fbm2(uvw * 0.95 + vec2(v_material * 0.27, v_face * 0.19));
  float micro = fbm2(uvw * 5.4 + vec2(v_material * 0.11, v_face * 0.23));
  color *= mix(1.0 - 0.03 * nsNear, 1.0 + 0.03 * nsNear, detail);
  color *= mix(1.0 - 0.04 * nsNear, 1.0 + 0.04 * nsNear, macro);
  color *= mix(1.0 - 0.02 * nsNear, 1.0 + 0.02 * nsNear, micro);
  vec2 edgeUv = abs(fract(uvw) - 0.5);
  float edgeFade = smoothstep(0.44, 0.5, max(edgeUv.x, edgeUv.y));
  color *= 1.0 - edgeFade * 0.035 * nsNear;

  if (v_material > -0.5) {
    if (isMat(1.0) > 0.5) {
      if (v_face < 0.5) {
        float turf = noise2(uvw * 3.0 + vec2(17.0, 5.0));
        color *= mix(1.0, mix(0.95, 1.04, turf), nsNear);
      } else if (v_face < 1.5) {
        color *= 0.72;
      } else {
        float dirtBlend = smoothstep(0.2, 0.8, fract(v_worldPos.y * 0.8 + detail * 0.25));
        color = mix(color, mix(color * 0.78, vec3(0.48, 0.36, 0.24), dirtBlend * 0.35), nsNear);
      }
    }

    if (isMat(16.0) > 0.5) {
      float straw = noise2(uvw * 3.6 + vec2(5.0, 14.0));
      color *= mix(1.0, mix(0.94, 1.03, straw), nsNear);
    }
    if (isMat(2.0) > 0.5) {
      float soil = noise2(uvw * 3.4 + vec2(3.0, 11.0));
      color *= mix(1.0, mix(0.9, 1.04, soil), nsNear);
    }
    if (isMat(3.0) > 0.5 || isMat(9.0) > 0.5) {
      float rock = noise2(uvw * 3.8 + vec2(7.0, 19.0));
      color *= mix(1.0, mix(0.9, 1.06, rock), nsNear);
    }
    if (isMat(4.0) > 0.5 || isMat(8.0) > 0.5) {
      float grain = noise2(uvw * 4.2 + vec2(2.0, 9.0));
      color *= mix(1.0, mix(0.95, 1.04, grain), nsNear);
    }
    if (isMat(5.0) > 0.5) {
      float leaf = noise2(uvw * 3.2 + vec2(13.0, 4.0));
      color *= mix(1.0, mix(0.88, 1.08, leaf), nsNear);
    }
    if (isMat(6.0) > 0.5) {
      float dune = noise2(uvw * 2.2 + vec2(8.0, 5.0));
      color *= mix(1.0, mix(0.94, 1.03, dune), nsNear);
    }
    if (isMat(7.0) > 0.5) {
      float wave = sin((uvw.x + uvw.y + u_cameraPos.x * 0.15 + u_cameraPos.z * 0.12) * 1.7) * 0.035;
      float caustic = fbm2(uvw * 3.4 + vec2(u_cameraPos.x, u_cameraPos.z) * 0.04);
      vec3 viewDir = normalize(u_cameraPos - v_worldPos);
      float fresnel = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 2.2);
      color = mix(color, vec3(0.44, 0.65, 0.88), 0.2 + 0.14 * nsNear);
      color = mix(color, vec3(0.72, 0.88, 0.98), fresnel * (0.22 + 0.25 * nsNear));
      color *= mix(1.0, 0.95 + wave + (caustic - 0.5) * 0.12, nsNear);
    }
    if (isMat(10.0) > 0.5) {
      float shimmer = noise2(uvw * 4.8 + vec2(u_cameraPos.x, u_cameraPos.z) * 0.03);
      color = mix(color, mix(color, vec3(0.88, 0.95, 1.0), 0.28), nsNear);
      color *= mix(1.0, mix(0.93, 1.05, shimmer), nsNear);
    }
    if (isMat(11.0) > 0.5) {
      color *= 1.18;
      color += vec3(0.08, 0.05, 0.01);
    }
    if (isMat(12.0) > 0.5) {
      float mortar = smoothstep(0.9, 1.0, fract(uvw.x * 0.45)) + smoothstep(0.9, 1.0, fract(uvw.y * 0.23));
      color *= 0.95;
      color -= mortar * 0.04;
    }
    if (isMat(13.0) > 0.5) {
      color *= 1.03;
    }
    if (isMat(14.0) > 0.5) {
      color = mix(color, vec3(0.95, 0.98, 1.0), 0.22);
    }
    if (isMat(15.0) > 0.5) {
      float strata = smoothstep(0.78, 1.0, fract(uvw.y * 0.56 + detail * 0.2));
      color *= 0.97 + strata * 0.05;
    }
    if (isMat(17.0) > 0.5) {
      float ribs = smoothstep(0.84, 1.0, fract(uvw.x * 2.0));
      color *= 0.95 + ribs * 0.06;
    }
  }

  float daylight = clamp(u_daylight, 0.0, 1.0);
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  float sat = mix(0.92, 1.08, daylight);
  color = mix(vec3(luma), color, sat);
  color *= mix(0.62, 1.03, daylight);

  float fog = clamp((distToCam - u_fogRange.x) / (u_fogRange.y - u_fogRange.x), 0.0, 1.0);
  color = mix(color, u_fogColor, fog);

  color = vec3(1.0) - exp(-color * u_exposure);
  color = pow(color, vec3(1.0 / 2.2));

  vec2 uv = gl_FragCoord.xy / u_resolution;
  float vignette = uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y);
  vignette = clamp(pow(vignette * 22.0, 0.25), 0.78, 1.0);
  color *= mix(1.0, vignette, u_vignetteStrength);

  gl_FragColor = vec4(color, 1.0);
}
`;

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }

  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const vs = createShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fs = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);

  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${info}`);
  }

  return program;
}

function perspectiveMatrix(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);

  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-9) return [0, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function viewMatrixFromCamera(x, y, z, yaw, pitch) {
  const cosPitch = Math.cos(pitch);
  const forward = normalize([Math.sin(yaw) * cosPitch, Math.sin(pitch), Math.cos(yaw) * cosPitch]);
  const right = normalize([Math.sin(yaw - Math.PI * 0.5), 0, Math.cos(yaw - Math.PI * 0.5)]);
  const up = normalize(cross(right, forward));

  const out = new Float32Array(16);

  out[0] = right[0];
  out[4] = right[1];
  out[8] = right[2];
  out[12] = -(right[0] * x + right[1] * y + right[2] * z);

  out[1] = up[0];
  out[5] = up[1];
  out[9] = up[2];
  out[13] = -(up[0] * x + up[1] * y + up[2] * z);

  out[2] = -forward[0];
  out[6] = -forward[1];
  out[10] = -forward[2];
  out[14] = forward[0] * x + forward[1] * y + forward[2] * z;

  out[3] = 0;
  out[7] = 0;
  out[11] = 0;
  out[15] = 1;

  return out;
}

function skyColor(dayTime, biome = "plains") {
  const daylight = 0.5 + 0.5 * Math.sin(dayTime * Math.PI * 2);
  const warm = Math.max(0, Math.min(1, Math.sin((dayTime - 0.22) * Math.PI * 2) * 0.6 + 0.4));

  let r = (20 + daylight * 95 + warm * 24) / 255;
  let g = (30 + daylight * 140 + warm * 18) / 255;
  let b = (50 + daylight * 190) / 255;

  if (biome === "desert") {
    r += 0.08;
    g += 0.04;
    b -= 0.03;
  } else if (biome === "taiga") {
    r -= 0.03;
    g += 0.01;
    b += 0.08;
  } else if (biome === "savanna") {
    r += 0.05;
    g += 0.02;
    b -= 0.01;
  }

  r = Math.max(0, Math.min(1, r));
  g = Math.max(0, Math.min(1, g));
  b = Math.max(0, Math.min(1, b));

  return [r, g, b];
}

function pushVertex(verts, x, y, z, r, g, b) {
  verts.push(x, y, z, r, g, b, -1, 0);
}

function pushQuad(verts, p0, p1, p2, p3, color) {
  const [r, g, b] = color;
  pushVertex(verts, p0[0], p0[1], p0[2], r, g, b);
  pushVertex(verts, p1[0], p1[1], p1[2], r, g, b);
  pushVertex(verts, p2[0], p2[1], p2[2], r, g, b);

  pushVertex(verts, p0[0], p0[1], p0[2], r, g, b);
  pushVertex(verts, p2[0], p2[1], p2[2], r, g, b);
  pushVertex(verts, p3[0], p3[1], p3[2], r, g, b);
}

function appendCuboid(verts, minX, minY, minZ, maxX, maxY, maxZ, color) {
  const top = [color[0] * 1.05, color[1] * 1.05, color[2] * 1.05];
  const bottom = [color[0] * 0.62, color[1] * 0.62, color[2] * 0.62];
  const front = [color[0], color[1], color[2]];
  const back = [color[0] * 0.92, color[1] * 0.92, color[2] * 0.92];
  const side = [color[0] * 0.82, color[1] * 0.82, color[2] * 0.82];

  pushQuad(verts, [minX, maxY, minZ], [maxX, maxY, minZ], [maxX, maxY, maxZ], [minX, maxY, maxZ], top);
  pushQuad(verts, [minX, minY, maxZ], [maxX, minY, maxZ], [maxX, minY, minZ], [minX, minY, minZ], bottom);
  pushQuad(verts, [minX, minY, maxZ], [maxX, minY, maxZ], [maxX, maxY, maxZ], [minX, maxY, maxZ], front);
  pushQuad(verts, [maxX, minY, minZ], [minX, minY, minZ], [minX, maxY, minZ], [maxX, maxY, minZ], back);
  pushQuad(verts, [minX, minY, minZ], [minX, minY, maxZ], [minX, maxY, maxZ], [minX, maxY, minZ], side);
  pushQuad(verts, [maxX, minY, maxZ], [maxX, minY, minZ], [maxX, maxY, minZ], [maxX, maxY, maxZ], side);
}

function paletteForKind(kind, hpRatio) {
  if (kind === "pig") return [0.95 * hpRatio, 0.72 * hpRatio, 0.74 * hpRatio];
  if (kind === "sheep") return [0.94 * hpRatio, 0.95 * hpRatio, 0.93 * hpRatio];
  if (kind === "cow") return [0.73 * hpRatio, 0.53 * hpRatio, 0.39 * hpRatio];
  if (kind === "chicken") return [0.95 * hpRatio, 0.94 * hpRatio, 0.75 * hpRatio];
  if (kind === "villager") return [0.70 * hpRatio, 0.84 * hpRatio, 0.92 * hpRatio];
  return [0.56 * hpRatio, 0.78 * hpRatio, 0.52 * hpRatio];
}

function appendHumanoid(verts, x, y, z, palette, stride, sway, bob) {
  const legLift = Math.sin(stride) * 0.06;

  appendCuboid(verts, x - 0.17 + sway, y + bob + 0.58, z - 0.12, x + 0.17 + sway, y + bob + 1.24, z + 0.12, palette);
  appendCuboid(verts, x - 0.14 + sway, y + bob + 1.24, z - 0.14, x + 0.14 + sway, y + bob + 1.56, z + 0.14, [
    palette[0] * 1.08,
    palette[1] * 1.05,
    palette[2] * 0.98,
  ]);
  appendCuboid(verts, x - 0.13 + sway, y + bob, z - 0.1, x - 0.02 + sway, y + bob + 0.58 + legLift, z + 0.1, palette);
  appendCuboid(verts, x + 0.02 + sway, y + bob, z - 0.1, x + 0.13 + sway, y + bob + 0.58 - legLift, z + 0.1, palette);
}

function appendHostileHumanoid(verts, mob, stride, sway, bob) {
  const x = mob.x;
  const y = mob.y;
  const z = mob.z;
  const hpRatio = Math.max(0.25, Math.min(1, (mob.health ?? 10) / Math.max(1, mob.maxHealth ?? 10)));
  const armSwing = Math.sin(stride + Math.PI * 0.5) * 0.09;
  const legLift = Math.sin(stride) * 0.09;
  const breathe = Math.sin(stride * 0.45 + (mob.id ?? 0) * 0.27) * 0.015;

  const moveX = mob._dirX ?? 0;
  const moveZ = mob._dirZ ?? 0;
  const moveLen = Math.hypot(moveX, moveZ);
  const dirX = moveLen > 1e-4 ? moveX / moveLen : 0;
  const dirZ = moveLen > 1e-4 ? moveZ / moveLen : 0;
  const faceOffsetX = dirX * 0.08;
  const faceOffsetZ = dirZ * 0.08;

  const skin = [0.42 * hpRatio, 0.78 * hpRatio, 0.46 * hpRatio];
  const armor = mob.builder
    ? [0.39 * hpRatio, 0.43 * hpRatio, 0.51 * hpRatio]
    : [0.24 * hpRatio, 0.55 * hpRatio, 0.74 * hpRatio];
  const tunic = mob.builder
    ? [0.18 * hpRatio, 0.28 * hpRatio, 0.38 * hpRatio]
    : [0.20 * hpRatio, 0.36 * hpRatio, 0.56 * hpRatio];
  const pants = [0.24 * hpRatio, 0.31 * hpRatio, 0.6 * hpRatio];
  const boots = [0.18 * hpRatio, 0.19 * hpRatio, 0.23 * hpRatio];

  const bodyMinY = y + bob + 0.58 + breathe;
  const bodyMaxY = y + bob + 1.24 + breathe;
  appendCuboid(verts, x - 0.2 + sway, bodyMinY, z - 0.13, x + 0.2 + sway, bodyMaxY, z + 0.13, tunic);
  appendCuboid(verts, x - 0.17 + sway, bodyMinY + 0.12, z - 0.12, x + 0.17 + sway, bodyMaxY - 0.08, z + 0.12, armor);
  appendCuboid(verts, x - 0.2 + sway, bodyMinY + 0.02, z - 0.14, x + 0.2 + sway, bodyMinY + 0.08, z + 0.14, [
    armor[0] * 0.78,
    armor[1] * 0.78,
    armor[2] * 0.78,
  ]);

  const headMinX = x - 0.17 + sway + faceOffsetX * 0.25;
  const headMaxX = x + 0.17 + sway + faceOffsetX * 0.25;
  const headMinZ = z - 0.17 + faceOffsetZ * 0.25;
  const headMaxZ = z + 0.17 + faceOffsetZ * 0.25;
  const headMinY = y + bob + 1.24 + breathe;
  const headMaxY = y + bob + 1.62 + breathe;
  appendCuboid(verts, headMinX, headMinY, headMinZ, headMaxX, headMaxY, headMaxZ, skin);
  appendCuboid(verts, headMinX - 0.02, headMaxY - 0.1, headMinZ - 0.02, headMaxX + 0.02, headMaxY + 0.05, headMaxZ + 0.02, [
    armor[0] * 0.86,
    armor[1] * 0.88,
    armor[2] * 0.92,
  ]);

  const eye = [0.07, 0.07, 0.09];
  appendCuboid(verts, x - 0.12 + sway + faceOffsetX * 0.4, y + bob + 1.38, z + 0.15 + faceOffsetZ * 0.35, x - 0.07 + sway + faceOffsetX * 0.4, y + bob + 1.43, z + 0.2 + faceOffsetZ * 0.35, eye);
  appendCuboid(verts, x + 0.07 + sway + faceOffsetX * 0.4, y + bob + 1.38, z + 0.15 + faceOffsetZ * 0.35, x + 0.12 + sway + faceOffsetX * 0.4, y + bob + 1.43, z + 0.2 + faceOffsetZ * 0.35, eye);
  appendCuboid(verts, x - 0.045 + sway + faceOffsetX * 0.4, y + bob + 1.31, z + 0.16 + faceOffsetZ * 0.35, x + 0.045 + sway + faceOffsetX * 0.4, y + bob + 1.34, z + 0.2 + faceOffsetZ * 0.35, [
    0.08,
    0.17,
    0.08,
  ]);

  const rightArmTopY = y + bob + 0.65 - armSwing + breathe * 0.6;
  const rightArmMidY = y + bob + 0.95 - armSwing * 0.45 + breathe * 0.4;
  const leftArmTopY = y + bob + 0.65 + armSwing + breathe * 0.6;
  const leftArmMidY = y + bob + 0.95 + armSwing * 0.45 + breathe * 0.4;

  appendCuboid(verts, x + 0.2 + sway, rightArmTopY, z - 0.1, x + 0.31 + sway, rightArmMidY, z + 0.1, tunic);
  appendCuboid(verts, x + 0.21 + sway, rightArmMidY, z - 0.09, x + 0.3 + sway, y + bob + 1.16 - armSwing * 0.25, z + 0.09, armor);
  appendCuboid(verts, x + 0.22 + sway, y + bob + 1.16 - armSwing * 0.25, z - 0.07, x + 0.29 + sway, y + bob + 1.22 - armSwing * 0.25, z + 0.07, skin);

  appendCuboid(verts, x - 0.31 + sway, leftArmTopY, z - 0.1, x - 0.2 + sway, leftArmMidY, z + 0.1, tunic);
  appendCuboid(verts, x - 0.3 + sway, leftArmMidY, z - 0.09, x - 0.21 + sway, y + bob + 1.16 + armSwing * 0.25, z + 0.09, armor);
  appendCuboid(verts, x - 0.29 + sway, y + bob + 1.16 + armSwing * 0.25, z - 0.07, x - 0.22 + sway, y + bob + 1.22 + armSwing * 0.25, z + 0.07, skin);

  appendCuboid(verts, x - 0.16 + sway, y + bob, z - 0.11, x - 0.03 + sway, y + bob + 0.6 + legLift, z + 0.11, pants);
  appendCuboid(verts, x + 0.03 + sway, y + bob, z - 0.11, x + 0.16 + sway, y + bob + 0.6 - legLift, z + 0.11, pants);
  appendCuboid(verts, x - 0.16 + sway, y + bob + 0.27, z - 0.1, x - 0.03 + sway, y + bob + 0.33, z + 0.1, [
    pants[0] * 0.86,
    pants[1] * 0.86,
    pants[2] * 0.86,
  ]);
  appendCuboid(verts, x + 0.03 + sway, y + bob + 0.27, z - 0.1, x + 0.16 + sway, y + bob + 0.33, z + 0.1, [
    pants[0] * 0.86,
    pants[1] * 0.86,
    pants[2] * 0.86,
  ]);
  appendCuboid(verts, x - 0.16 + sway, y + bob, z + 0.08, x - 0.03 + sway, y + bob + 0.1, z + 0.15, boots);
  appendCuboid(verts, x + 0.03 + sway, y + bob, z + 0.08, x + 0.16 + sway, y + bob + 0.1, z + 0.15, boots);

  const weaponPivotX = x + 0.285 + sway + dirX * 0.06;
  const weaponPivotY = y + bob + 1.0 - armSwing * 0.45;
  const weaponPivotZ = z + 0.015 + dirZ * 0.06;
  const handle = [0.5 * hpRatio, 0.34 * hpRatio, 0.2 * hpRatio];
  const metal = [0.78 * hpRatio, 0.82 * hpRatio, 0.92 * hpRatio];

  if (mob.builder) {
    appendCuboid(verts, weaponPivotX - 0.028, weaponPivotY - 0.22, weaponPivotZ - 0.028, weaponPivotX + 0.028, weaponPivotY + 0.22, weaponPivotZ + 0.028, handle);
    appendCuboid(verts, weaponPivotX - 0.12, weaponPivotY + 0.16, weaponPivotZ - 0.05, weaponPivotX + 0.12, weaponPivotY + 0.26, weaponPivotZ + 0.05, metal);
    appendCuboid(verts, weaponPivotX - 0.04, weaponPivotY + 0.16, weaponPivotZ - 0.12, weaponPivotX + 0.04, weaponPivotY + 0.26, weaponPivotZ + 0.12, [
      metal[0] * 0.92,
      metal[1] * 0.92,
      metal[2] * 0.92,
    ]);
    appendCuboid(verts, x - 0.36 + sway, y + bob + 0.77 + armSwing * 0.25, z - 0.13, x - 0.21 + sway, y + bob + 1.04 + armSwing * 0.25, z + 0.13, [
      0.34 * hpRatio,
      0.39 * hpRatio,
      0.47 * hpRatio,
    ]);
  } else {
    appendCuboid(verts, weaponPivotX - 0.022, weaponPivotY - 0.18, weaponPivotZ - 0.022, weaponPivotX + 0.022, weaponPivotY + 0.22, weaponPivotZ + 0.022, handle);
    appendCuboid(verts, weaponPivotX - 0.08, weaponPivotY + 0.04, weaponPivotZ - 0.038, weaponPivotX + 0.08, weaponPivotY + 0.1, weaponPivotZ + 0.038, [
      0.66 * hpRatio,
      0.53 * hpRatio,
      0.28 * hpRatio,
    ]);
    appendCuboid(verts, weaponPivotX - 0.032, weaponPivotY + 0.1, weaponPivotZ - 0.032, weaponPivotX + 0.032, weaponPivotY + 0.42, weaponPivotZ + 0.032, metal);
    appendCuboid(verts, weaponPivotX - 0.018, weaponPivotY + 0.42, weaponPivotZ - 0.018, weaponPivotX + 0.018, weaponPivotY + 0.52, weaponPivotZ + 0.018, [
      metal[0] * 1.05,
      metal[1] * 1.05,
      metal[2] * 1.05,
    ]);
  }
}

function appendMobHealthBar(verts, mob, phase) {
  const maxHp = Math.max(1, mob.maxHealth ?? 10);
  const hp = Math.max(0, Math.min(maxHp, mob.health ?? maxHp));
  const ratio = hp / maxHp;
  const baseY = mob.y + (mob.category === "hostile" ? 1.84 : 1.46) + Math.sin(phase * 0.7) * 0.01;
  const halfW = mob.category === "hostile" ? 0.27 : 0.23;
  const depth = 0.022;
  const h = 0.045;

  appendCuboid(verts, mob.x - halfW, baseY, mob.z - depth, mob.x + halfW, baseY + h, mob.z + depth, [0.1, 0.1, 0.12]);

  if (ratio <= 0) return;

  const fillW = (halfW * 2 - 0.02) * ratio;
  const startX = mob.x - halfW + 0.01;
  const endX = startX + fillW;
  const fillColor = [Math.min(1, 2 - ratio * 1.4), Math.max(0.15, 0.3 + ratio * 0.85), 0.2];
  appendCuboid(verts, startX, baseY + 0.006, mob.z - depth + 0.004, endX, baseY + h - 0.006, mob.z + depth - 0.004, fillColor);
}

function appendQuadruped(verts, x, y, z, palette, stride, sway, bob, bodyHeight = 0.64, headScale = 0.2) {
  const step = Math.sin(stride) * 0.05;
  appendCuboid(verts, x - 0.27 + sway, y + bob + 0.36, z - 0.15, x + 0.27 + sway, y + bob + 0.36 + bodyHeight, z + 0.2, palette);
  appendCuboid(
    verts,
    x - headScale + sway,
    y + bob + 0.45,
    z + 0.21,
    x + headScale + sway,
    y + bob + 0.45 + headScale * 1.35,
    z + 0.21 + headScale * 1.35,
    [palette[0] * 1.04, palette[1] * 1.04, palette[2] * 0.99],
  );

  const legColor = [palette[0] * 0.9, palette[1] * 0.88, palette[2] * 0.86];
  appendCuboid(verts, x - 0.22 + sway, y + bob, z - 0.11, x - 0.13 + sway, y + bob + 0.37 + step, z - 0.02, legColor);
  appendCuboid(verts, x + 0.13 + sway, y + bob, z - 0.11, x + 0.22 + sway, y + bob + 0.37 - step, z - 0.02, legColor);
  appendCuboid(verts, x - 0.22 + sway, y + bob, z + 0.1, x - 0.13 + sway, y + bob + 0.37 - step, z + 0.19, legColor);
  appendCuboid(verts, x + 0.13 + sway, y + bob, z + 0.1, x + 0.22 + sway, y + bob + 0.37 + step, z + 0.19, legColor);
}

function appendMobBox(verts, mob, timeSec) {
  const speed = Math.max(0, mob._speed ?? 0);
  const stride = Math.min(1, speed / 2.8);
  const phase = timeSec * (2 + stride * 7) + (mob.id ?? 0) * 1.173;
  const bob = Math.sin(phase) * (0.01 + stride * 0.05);
  const sway = Math.cos(phase * 0.7) * (0.01 + stride * 0.03);
  const hpRatio = Math.max(0.25, Math.min(1, (mob.health ?? 10) / (mob.maxHealth ?? 10)));
  const palette = paletteForKind(mob.kind, hpRatio);
  if (mob.following) {
    palette[0] = Math.min(1, palette[0] * 0.88 + 0.12);
    palette[1] = Math.min(1, palette[1] * 1.2 + 0.08);
    palette[2] = Math.min(1, palette[2] * 0.86 + 0.04);
  }
  if (mob.tethered) {
    palette[0] = Math.min(1, palette[0] * 0.82 + 0.06);
    palette[1] = Math.min(1, palette[1] * 1.05 + 0.08);
    palette[2] = Math.min(1, palette[2] * 1.22 + 0.16);
  }
  const stepPhase = phase * (2.1 + stride * 1.8);

  if (mob.category === "hostile") {
    appendHostileHumanoid(verts, mob, stepPhase, sway, bob);
    appendMobHealthBar(verts, mob, phase);
    return;
  }

  if (mob.kind === "villager") {
    appendHumanoid(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob);
    appendMobHealthBar(verts, mob, phase);
    return;
  }

  if (mob.kind === "chicken") {
    appendQuadruped(verts, mob.x, mob.y + 0.02, mob.z, palette, stepPhase, sway, bob, 0.34, 0.14);
    appendMobHealthBar(verts, mob, phase);
    return;
  }

  if (mob.kind === "sheep") {
    appendQuadruped(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob, 0.72, 0.18);
    appendMobHealthBar(verts, mob, phase);
    return;
  }

  if (mob.kind === "cow") {
    appendQuadruped(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob, 0.68, 0.2);
    appendMobHealthBar(verts, mob, phase);
    return;
  }

  appendQuadruped(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob, 0.6, 0.18);
  appendMobHealthBar(verts, mob, phase);
}

export function createWebGLRenderer(canvas) {
  const gl = canvas.getContext("webgl", {
    antialias: true,
    alpha: false,
    depth: true,
    powerPreference: "high-performance",
  });

  if (!gl) {
    throw new Error("WebGL is not supported in this browser");
  }

  const program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
  gl.useProgram(program);

  const aPosition = gl.getAttribLocation(program, "a_position");
  const aColor = gl.getAttribLocation(program, "a_color");
  const aMaterial = gl.getAttribLocation(program, "a_material");
  const aFace = gl.getAttribLocation(program, "a_face");
  const uProjection = gl.getUniformLocation(program, "u_projection");
  const uView = gl.getUniformLocation(program, "u_view");
  const uCameraPos = gl.getUniformLocation(program, "u_cameraPos");
  const uFogColor = gl.getUniformLocation(program, "u_fogColor");
  const uFogRange = gl.getUniformLocation(program, "u_fogRange");
  const uExposure = gl.getUniformLocation(program, "u_exposure");
  const uDaylight = gl.getUniformLocation(program, "u_daylight");
  const uResolution = gl.getUniformLocation(program, "u_resolution");
  const uVignetteStrength = gl.getUniformLocation(program, "u_vignetteStrength");
  const uTextureNoise = gl.getUniformLocation(program, "u_textureNoise");

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  const buffers = new Map();
  const mobBuffer = gl.createBuffer();
  const mobMotion = new Map();
  let mobList = [];
  let mobVertexCount = 0;
  let projection = perspectiveMatrix(RENDER.fovDeg, 1, RENDER.near, RENDER.far);
  let worldMeta = null;
  const postFx = {
    fogNear: 26,
    fogFar: 170,
    exposure: 1.08,
    vignetteStrength: 0.18,
    textureNoise: 0.14,
  };

  function chunkCoordsFromId(chunkId) {
    const { chunkCountX, chunkCountZ } = worldMeta;
    const layer = chunkCountX * chunkCountZ;
    const cy = Math.floor(chunkId / layer);
    const rem = chunkId - cy * layer;
    const cz = Math.floor(rem / chunkCountX);
    const cx = rem - cz * chunkCountX;
    return [cx, cy, cz];
  }

  function setWorldMeta(meta) {
    worldMeta = meta;
  }

  function setPostFxOptions(options = {}) {
    if (Number.isFinite(options.fogNear)) {
      postFx.fogNear = Math.max(0, options.fogNear);
    }
    if (Number.isFinite(options.fogFar)) {
      postFx.fogFar = Math.max(postFx.fogNear + 1, options.fogFar);
    }
    if (Number.isFinite(options.exposure)) {
      postFx.exposure = Math.max(0.1, options.exposure);
    }
    if (Number.isFinite(options.vignetteStrength)) {
      postFx.vignetteStrength = Math.min(1, Math.max(0, options.vignetteStrength));
    }
    if (Number.isFinite(options.textureNoise)) {
      postFx.textureNoise = Math.min(1, Math.max(0, options.textureNoise));
    }
  }

  function applyMeshUpdates(meshUpdates) {
    for (const update of meshUpdates) {
      let ref = buffers.get(update.chunkId);
      if (!ref) {
        ref = {
          buffer: gl.createBuffer(),
          version: 0,
          vertexCount: 0,
        };
        buffers.set(update.chunkId, ref);
      }

      ref.version = update.version;
      ref.vertexCount = update.vertexCount;

      gl.bindBuffer(gl.ARRAY_BUFFER, ref.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, update.vertexData, gl.STATIC_DRAW);
    }
  }

  function rebuildMobBuffer(timeSec) {
    const verts = [];
    for (const mob of mobList) {
      appendMobBox(verts, mob, timeSec);
    }

    mobVertexCount = verts.length / 8;
    gl.bindBuffer(gl.ARRAY_BUFFER, mobBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
  }

  function setMobs(mobs = []) {
    const nowSec = performance.now() * 0.001;
    const nextList = [];
    const keepIds = new Set();

    for (const mob of mobs) {
      const prev = mobMotion.get(mob.id);
      let speed = 0;
      let dirX = prev?.dirX ?? 0;
      let dirZ = prev?.dirZ ?? 1;
      if (prev) {
        const dt = Math.max(0.001, nowSec - prev.t);
        const dx = mob.x - prev.x;
        const dz = mob.z - prev.z;
        const dist = Math.hypot(dx, dz);
        speed = dist / dt;
        if (dist > 1e-4) {
          dirX = dx / dist;
          dirZ = dz / dist;
        }
      }

      mobMotion.set(mob.id, { x: mob.x, z: mob.z, t: nowSec, dirX, dirZ });
      keepIds.add(mob.id);
      nextList.push({ ...mob, _speed: speed, _dirX: dirX, _dirZ: dirZ });
    }

    for (const mobId of [...mobMotion.keys()]) {
      if (!keepIds.has(mobId)) {
        mobMotion.delete(mobId);
      }
    }

    mobList = nextList;
    if (mobList.length === 0) {
      mobVertexCount = 0;
    }
  }

  function resize(width, height, dpr = globalThis.devicePixelRatio || 1) {
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));

    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);

    projection = perspectiveMatrix(RENDER.fovDeg, w / h, RENDER.near, RENDER.far);
  }

  function render(camera) {
    const sky = skyColor(camera.dayTime, camera.biome ?? "plains");
    const daylight = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.sin((camera.dayTime ?? 0) * Math.PI * 2)));
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!worldMeta) return;

    gl.useProgram(program);
    gl.uniformMatrix4fv(uProjection, false, projection);
    gl.uniform3f(uCameraPos, camera.x, camera.y, camera.z);
    gl.uniform3f(uFogColor, sky[0], sky[1], sky[2]);
    gl.uniform2f(uFogRange, postFx.fogNear, postFx.fogFar);
    gl.uniform1f(uExposure, postFx.exposure);
    gl.uniform1f(uDaylight, daylight);
    gl.uniform2f(uResolution, canvas.width, canvas.height);
    gl.uniform1f(uVignetteStrength, postFx.vignetteStrength);
    gl.uniform1f(uTextureNoise, postFx.textureNoise);

    const view = viewMatrixFromCamera(camera.x, camera.y, camera.z, camera.yaw, camera.pitch);
    gl.uniformMatrix4fv(uView, false, view);

    const pcx = Math.floor(camera.x / worldMeta.chunkSize);
    const pcy = Math.floor(camera.y / worldMeta.chunkSize);
    const pcz = Math.floor(camera.z / worldMeta.chunkSize);

    for (const [chunkId, meshRef] of buffers.entries()) {
      if (meshRef.vertexCount === 0) continue;

      const [cx, cy, cz] = chunkCoordsFromId(chunkId);
      if (Math.abs(cx - pcx) > RENDER.chunkViewDistance) continue;
      if (Math.abs(cy - pcy) > RENDER.chunkViewDistance) continue;
      if (Math.abs(cz - pcz) > RENDER.chunkViewDistance) continue;

      gl.bindBuffer(gl.ARRAY_BUFFER, meshRef.buffer);

      gl.enableVertexAttribArray(aPosition);
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 32, 0);

      gl.enableVertexAttribArray(aColor);
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 32, 12);

      gl.enableVertexAttribArray(aMaterial);
      gl.vertexAttribPointer(aMaterial, 1, gl.FLOAT, false, 32, 24);

      gl.enableVertexAttribArray(aFace);
      gl.vertexAttribPointer(aFace, 1, gl.FLOAT, false, 32, 28);

      gl.drawArrays(gl.TRIANGLES, 0, meshRef.vertexCount);
    }

    if (mobList.length > 0) {
      rebuildMobBuffer(performance.now() * 0.001);
    }

    if (mobVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mobBuffer);

      gl.enableVertexAttribArray(aPosition);
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 32, 0);

      gl.enableVertexAttribArray(aColor);
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 32, 12);

      gl.enableVertexAttribArray(aMaterial);
      gl.vertexAttribPointer(aMaterial, 1, gl.FLOAT, false, 32, 24);

      gl.enableVertexAttribArray(aFace);
      gl.vertexAttribPointer(aFace, 1, gl.FLOAT, false, 32, 28);

      gl.drawArrays(gl.TRIANGLES, 0, mobVertexCount);
    }
  }

  return {
    setWorldMeta,
    applyMeshUpdates,
    setMobs,
    resize,
    render,
    setPostFxOptions,
  };
}
