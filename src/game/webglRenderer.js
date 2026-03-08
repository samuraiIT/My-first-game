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
  }

  return {
    setWorldMeta,
    applyMeshUpdates,
    resize,
    render,
    setPostFxOptions,
  };
}
