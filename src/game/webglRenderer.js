import { RENDER } from "./constants.js";

const VERTEX_SHADER = `
attribute vec3 a_position;
attribute vec3 a_color;
uniform mat4 u_projection;
uniform mat4 u_view;
varying vec3 v_color;
varying vec3 v_worldPos;

void main() {
  gl_Position = u_projection * u_view * vec4(a_position, 1.0);
  v_color = a_color;
  v_worldPos = a_position;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 v_color;
varying vec3 v_worldPos;
uniform vec3 u_cameraPos;
uniform vec3 u_fogColor;
uniform vec2 u_fogRange;
uniform float u_exposure;
uniform vec2 u_resolution;
uniform float u_vignetteStrength;

void main() {
  vec3 color = v_color;

  vec3 cell = floor(v_worldPos * 3.0);
  float texNoise = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float texFactor = mix(0.9, 1.08, texNoise);
  color *= texFactor;

  float dist = distance(v_worldPos, u_cameraPos);
  float fog = clamp((dist - u_fogRange.x) / (u_fogRange.y - u_fogRange.x), 0.0, 1.0);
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

function skyColor(dayTime) {
  const daylight = 0.5 + 0.5 * Math.sin(dayTime * Math.PI * 2);
  const warm = Math.max(0, Math.min(1, Math.sin((dayTime - 0.22) * Math.PI * 2) * 0.6 + 0.4));

  const r = (20 + daylight * 95 + warm * 24) / 255;
  const g = (30 + daylight * 140 + warm * 18) / 255;
  const b = (50 + daylight * 190) / 255;

  return [r, g, b];
}

function pushVertex(verts, x, y, z, r, g, b) {
  verts.push(x, y, z, r, g, b);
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
  const stepPhase = phase * (2.1 + stride * 1.8);

  if (mob.kind === "villager" || mob.category === "hostile") {
    appendHumanoid(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob);
    return;
  }

  if (mob.kind === "chicken") {
    appendQuadruped(verts, mob.x, mob.y + 0.02, mob.z, palette, stepPhase, sway, bob, 0.34, 0.14);
    return;
  }

  if (mob.kind === "sheep") {
    appendQuadruped(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob, 0.72, 0.18);
    return;
  }

  if (mob.kind === "cow") {
    appendQuadruped(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob, 0.68, 0.2);
    return;
  }

  appendQuadruped(verts, mob.x, mob.y, mob.z, palette, stepPhase, sway, bob, 0.6, 0.18);
}

export function createWebGLRenderer(canvas) {
  const gl = canvas.getContext("webgl", {
    antialias: false,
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
  const uProjection = gl.getUniformLocation(program, "u_projection");
  const uView = gl.getUniformLocation(program, "u_view");
  const uCameraPos = gl.getUniformLocation(program, "u_cameraPos");
  const uFogColor = gl.getUniformLocation(program, "u_fogColor");
  const uFogRange = gl.getUniformLocation(program, "u_fogRange");
  const uExposure = gl.getUniformLocation(program, "u_exposure");
  const uResolution = gl.getUniformLocation(program, "u_resolution");
  const uVignetteStrength = gl.getUniformLocation(program, "u_vignetteStrength");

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
    fogNear: 18,
    fogFar: 130,
    exposure: 1.32,
    vignetteStrength: 1,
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

    mobVertexCount = verts.length / 6;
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
      if (prev) {
        const dt = Math.max(0.001, nowSec - prev.t);
        speed = Math.hypot(mob.x - prev.x, mob.z - prev.z) / dt;
      }

      mobMotion.set(mob.id, { x: mob.x, z: mob.z, t: nowSec });
      keepIds.add(mob.id);
      nextList.push({ ...mob, _speed: speed });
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
    const sky = skyColor(camera.dayTime);
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!worldMeta) return;

    gl.useProgram(program);
    gl.uniformMatrix4fv(uProjection, false, projection);
    gl.uniform3f(uCameraPos, camera.x, camera.y, camera.z);
    gl.uniform3f(uFogColor, sky[0], sky[1], sky[2]);
    gl.uniform2f(uFogRange, postFx.fogNear, postFx.fogFar);
    gl.uniform1f(uExposure, postFx.exposure);
    gl.uniform2f(uResolution, canvas.width, canvas.height);
    gl.uniform1f(uVignetteStrength, postFx.vignetteStrength);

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
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 24, 0);

      gl.enableVertexAttribArray(aColor);
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 24, 12);

      gl.drawArrays(gl.TRIANGLES, 0, meshRef.vertexCount);
    }

    if (mobList.length > 0) {
      rebuildMobBuffer(performance.now() * 0.001);
    }

    if (mobVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mobBuffer);

      gl.enableVertexAttribArray(aPosition);
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 24, 0);

      gl.enableVertexAttribArray(aColor);
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 24, 12);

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
