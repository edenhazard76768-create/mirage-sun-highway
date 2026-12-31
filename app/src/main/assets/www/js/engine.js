/* ==========================================================================
   MIRAGE: SUN HIGHWAY — Core 60 FPS WebGL2 PBR Engine & Game Simulation
   Zero per-frame allocations in hot loops, sliding curved highway + desert
   canyon terrain, smart AI traffic, realistic RWD drift physics, particles.
   ========================================================================== */
(function (global) {
  'use strict';

  const M = global.MMath;
  const Sh = global.MShaders;
  const Tx = global.MTextures;
  const Ms = global.MMeshes;

  const PRESETS = {
    sunset: {
      name: 'الغروب الناري',
      sunDir: normalize3(0.28, 0.12, -0.95),
      zenith: [0.045, 0.075, 0.26],
      horizon: [0.92, 0.34, 0.14],
      sunCol: [1.45, 0.58, 0.20],
      ambient: [0.22, 0.16, 0.26],
      sand: [0.64, 0.34, 0.17],
      rock: [0.36, 0.16, 0.11],
      night: 0.28,
      fog: 0.00205,
    },
    dawn: {
      name: 'فجر الصحراء',
      sunDir: normalize3(-0.42, 0.34, -0.84),
      zenith: [0.09, 0.32, 0.78],
      horizon: [0.80, 0.72, 0.62],
      sunCol: [1.08, 0.92, 0.72],
      ambient: [0.30, 0.38, 0.50],
      sand: [0.72, 0.54, 0.34],
      rock: [0.46, 0.29, 0.19],
      night: 0.0,
      fog: 0.00175,
    },
    night: {
      name: 'ليل السراب',
      sunDir: normalize3(0.36, 0.34, -0.87),
      zenith: [0.012, 0.020, 0.068],
      horizon: [0.06, 0.09, 0.19],
      sunCol: [0.42, 0.56, 0.88],
      ambient: [0.11, 0.14, 0.23],
      sand: [0.12, 0.11, 0.15],
      rock: [0.08, 0.08, 0.12],
      night: 0.95,
      fog: 0.00255,
    },
  };

  const CARS = {
    mirage: {
      name: 'السراب GT',
      paint: [0.82, 0.09, 0.11],
      accent: [1.0, 0.72, 0.16],
      maxSpeed: 342, accel: 34, grip: 1.06, nitroRate: 1.05,
    },
    bolt: {
      name: 'البرق RS',
      paint: [0.76, 0.80, 0.86],
      accent: [0.18, 0.84, 1.0],
      maxSpeed: 368, accel: 36, grip: 0.98, nitroRate: 1.18,
    },
    storm: {
      name: 'العاصفة X',
      paint: [0.08, 0.09, 0.11],
      accent: [1.0, 0.48, 0.06],
      maxSpeed: 332, accel: 38, grip: 1.18, nitroRate: 1.12,
    },
  };

  const TRAFFIC_COLORS = [
    [0.86, 0.85, 0.82], // Pearl white (classic Gulf cruiser!)
    [0.62, 0.65, 0.69], // Silver metallic
    [0.14, 0.16, 0.19], // Obsidian black
    [0.16, 0.30, 0.48], // Deep slate blue
    [0.58, 0.14, 0.12], // Burgundy
    [0.72, 0.62, 0.44], // Desert champagne sand
  ];

  function normalize3(x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(sh));
      throw new Error(gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(p));
      throw new Error(gl.getProgramInfoLog(p));
    }
    const uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      uniforms[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { program: p, u: uniforms };
  }

  function invertMat4(out, m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return out;
    det = 1.0 / det;

    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }

  class MirageEngine {
    constructor(canvas, onHudUpdate, onEvent) {
      this.canvas = canvas;
      this.onHudUpdate = onHudUpdate || (() => {});
      this.onEvent = onEvent || (() => {});

      const gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      if (!gl) {
        throw new Error('WebGL2 is not supported on this device.');
      }
      this.gl = gl;

      this.audio = new global.MirageAudio();

      // Settings & state
      this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover'
      this.mode = 'endless'; // 'endless' | 'checkpoint'
      this.carKey = 'mirage';
      this.timeKey = 'sunset';
      this.camMode = 0; // 0: chase, 1: close, 2: hood, 3: cinematic
      this.quality = 'ultra'; // 'ultra' | 'high' | 'smooth'
      this.autoThrottle = true;
      this.headlightsOn = true;

      // Input state
      this.input = { left: 0, right: 0, accel: 0, brake: 0, drift: 0, nitro: 0, steerAnalog: 0 };

      // Player physics state
      this.player = {
        s: 0,
        lat: 2.0,
        vLat: 0,
        speed: 44,      // m/s (158 km/h cruise on title screen!)
        yawSlip: 0,     // visual drift slip angle (radians)
        steerAngle: 0,  // front wheel steer angle
        wheelSpin: 0,
        roll: 0,
        pitch: 0,
        rpm: 0.45,
        gear: 3,
        nitro: 100,
        nitroActive: 0,
        brakeGlow: 0,
        wingAngle: 0,
        shake: 0,
        invuln: 0,
        hp: 100,
        worldX: 0, worldY: 0, worldZ: 0,
        heading: 0,
        roadSlope: 0,
        roadBank: 0,
      };

      // Score & session stats
      this.stats = {
        score: 0,
        driftScore: 0,
        driftCombo: 1,
        driftTimer: 0,
        nearMisses: 0,
        maxSpeedKmh: 0,
        longestDrift: 0,
        currentDriftDist: 0,
        distanceKm: 0,
        timeLeft: 42,
        checkpoints: 0,
        nextCheckpointS: 650,
        elapsed: 0,
      };

      // FPS counter
      this.fps = 60;
      this._fpsFrames = 0;
      this._fpsTimer = 0;
      this._hudTimer = 0;
      this._simTime = 0;
      this._lastFrame = 0;
      this._rafId = 0;

      // Scratch matrices (zero allocations per frame)
      this.matProj = M.mat4Create();
      this.matView = M.mat4Create();
      this.matViewProj = M.mat4Create();
      this.matInvViewProj = M.mat4Create();
      this.matModel = M.mat4Create();
      this.matChild = M.mat4Create();
      this.matTmp = M.mat4Create();
      this.camPos = [0, 3, 10];
      this.camLook = [0, 1, -20];
      this.camTargetPos = [0, 3, 10];
      this.camFov = 58;
      this._projVec = [0, 0, 0, 0];

      // Initialize GPU resources
      this._initPrograms();
      this.textures = Tx.createAllTextures(gl);
      this.meshes = Ms.createAllMeshes(gl);
      this._initSkyQuad();
      this._initRoadBuffer();
      this._initTerrainBuffer();
      this._initSpriteBuffers();
      this._initTraffic();
      this._initParticles();

      this.resize();
      this._lastFrame = performance.now();
      this._loop = this._loop.bind(this);
      this._rafId = requestAnimationFrame(this._loop);
    }

    _initPrograms() {
      const gl = this.gl;
      this.pSky = createProgram(gl, Sh.SKY_VS, Sh.SKY_FS);
      this.pRoad = createProgram(gl, Sh.ROAD_VS, Sh.ROAD_FS);
      this.pTerrain = createProgram(gl, Sh.TERRAIN_VS, Sh.TERRAIN_FS);
      this.pPbr = createProgram(gl, Sh.PBR_VS, Sh.PBR_FS);
      this.pSprite = createProgram(gl, Sh.SPRITE_VS, Sh.SPRITE_FS);
    }

    _initSkyQuad() {
      const gl = this.gl;
      this.skyVao = gl.createVertexArray();
      gl.bindVertexArray(this.skyVao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
    }

    _initRoadBuffer() {
      const gl = this.gl;
      this.roadSegs = 128; // covers ~416m ahead & 32m behind smoothly
      this.roadStep = 3.5;
      const cols = 3; // left edge, center crown, right edge
      const verts = (this.roadSegs + 1) * cols;
      this.roadData = new Float32Array(verts * 8); // pos(3) + norm(3) + uv(2)
      const indices = new Uint16Array(this.roadSegs * 2 * 6);
      let k = 0;
      for (let i = 0; i < this.roadSegs; i++) {
        for (let j = 0; j < 2; j++) {
          const a = i * cols + j;
          const b = a + 1;
          const c = a + cols + 1;
          const d = a + cols;
          indices[k++] = a; indices[k++] = b; indices[k++] = c;
          indices[k++] = a; indices[k++] = c; indices[k++] = d;
        }
      }
      this.roadIdxCount = k;
      this.roadVao = gl.createVertexArray();
      gl.bindVertexArray(this.roadVao);
      this.roadVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.roadVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.roadData.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
    }

    _updateRoadBuffer(sBase) {
      const gl = this.gl;
      const step = this.roadStep;
      const hw = M.ROAD_HALF_WIDTH;
      const data = this.roadData;
      const sStart = Math.floor(sBase / step) * step - 28.0;
      let o = 0;
      for (let i = 0; i <= this.roadSegs; i++) {
        const s = sStart + i * step;
        const cx = M.trackX(s);
        const cy = M.trackY(s);
        const cz = -s;
        const dx = M.trackDxDs(s);
        const dy = M.trackDyDs(s);
        const bank = M.trackBank(s);

        // Orthonormal frame along road
        const tLen = Math.hypot(dx, dy, 1.0);
        const tx = dx / tLen, ty = dy / tLen, tz = -1.0 / tLen;
        // Right = tangent x worldUp
        let rx = -tz, ry = 0, rz = tx;
        const rLen = Math.hypot(rx, rz) || 1;
        rx /= rLen; rz /= rLen;
        // Up = right x tangent
        let ux = ry * tz - rz * ty;
        let uy = rz * tx - rx * tz;
        let uz = rx * ty - ry * tx;
        // Apply subtle banking
        const cb = Math.cos(bank), sb = Math.sin(bank);
        const brx = rx * cb + ux * sb, bry = ry * cb + uy * sb, brz = rz * cb + uz * sb;
        const bux = ux * cb - rx * sb, buy = uy * cb - ry * sb, buz = uz * cb - rz * sb;

        for (let j = 0; j < 3; j++) {
          const side = j - 1; // -1, 0, +1
          const crown = j === 1 ? 0.04 : 0.0;
          data[o++] = cx + brx * side * hw;
          data[o++] = cy + bry * side * hw + crown;
          data[o++] = cz + brz * side * hw;
          data[o++] = bux;
          data[o++] = buy;
          data[o++] = buz;
          data[o++] = side;
          data[o++] = s;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.roadVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    }

    _initTerrainBuffer() {
      const gl = this.gl;
      this.terSegsZ = 56;
      this.terStepZ = 8.5;
      // Lateral offsets from road center (left & right desert dunes + canyon mesas)
      this.terLat = [-175, -118, -74, -44, -24, -13.5, -10.0, 10.0, 13.5, 24, 44, 74, 118, 175];
      const cols = this.terLat.length;
      const verts = (this.terSegsZ + 1) * cols;
      this.terData = new Float32Array(verts * 8); // pos(3) + norm(3) + meta(2)
      // Connect quads on left side (0..5) and right side (7..12); skip gap over asphalt (6->7)
      const idxList = [];
      for (let i = 0; i < this.terSegsZ; i++) {
        for (let j = 0; j < cols - 1; j++) {
          if (j === 6) continue; // road deck occupies [-10..+10]
          const a = i * cols + j;
          const b = a + 1;
          const c = a + cols + 1;
          const d = a + cols;
          idxList.push(a, b, c, a, c, d);
        }
      }
      this.terIdxCount = idxList.length;
      this.terVao = gl.createVertexArray();
      gl.bindVertexArray(this.terVao);
      this.terVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.terVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.terData.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idxList), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this._terGridY = new Float32Array(verts);
      this._terGridX = new Float32Array(verts);
    }

    _updateTerrainBuffer(sBase) {
      const gl = this.gl;
      const step = this.terStepZ;
      const lat = this.terLat;
      const cols = lat.length;
      const rows = this.terSegsZ + 1;
      const sStart = Math.floor(sBase / step) * step - 34.0;
      const gx = this._terGridX;
      const gy = this._terGridY;
      const data = this.terData;

      // Pass 1: heights
      for (let i = 0; i < rows; i++) {
        const s = sStart + i * step;
        const cx = M.trackX(s);
        const cy = M.trackY(s);
        for (let j = 0; j < cols; j++) {
          const wx = cx + lat[j];
          const k = i * cols + j;
          gx[k] = wx;
          gy[k] = M.desertTerrainHeight(wx, s, cx, cy);
        }
      }

      // Pass 2: smooth finite-difference normals & pack VBO
      let o = 0;
      for (let i = 0; i < rows; i++) {
        const s = sStart + i * step;
        const cy = M.trackY(s);
        const cz = -s;
        for (let j = 0; j < cols; j++) {
          const k = i * cols + j;
          const wx = gx[k];
          const wy = gy[k];
          // Central differences
          const jl = Math.max(0, j - 1);
          const jr = Math.min(cols - 1, j + 1);
          const il = Math.max(0, i - 1);
          const ir = Math.min(rows - 1, i + 1);
          const dHx = (gy[i * cols + jr] - gy[i * cols + jl]) / ((gx[i * cols + jr] - gx[i * cols + jl]) || 1);
          const dHz = (gy[ir * cols + j] - gy[il * cols + j]) / (-(ir - il) * step || -1);
          let nx = -dHx, ny = 1.0, nz = -dHz;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          data[o++] = wx;
          data[o++] = wy;
          data[o++] = cz;
          data[o++] = nx / nLen;
          data[o++] = ny / nLen;
          data[o++] = nz / nLen;
          data[o++] = Math.abs(lat[j]);
          data[o++] = cy;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.terVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    }

    _initSpriteBuffers() {
      const gl = this.gl;
      this.maxSprites = 320;
      this.spriteVerts = new Float32Array(this.maxSprites * 6 * 9); // 6 verts * (pos3 + uv2 + col4)
      this.spriteCount = 0;
      this.spriteVao = gl.createVertexArray();
      gl.bindVertexArray(this.spriteVao);
      this.spriteVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.spriteVerts.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
      gl.bindVertexArray(null);
    }

    _pushGroundQuad(cx, cy, cz, yaw, halfW, halfL, r, g, b, a) {
      if (this.spriteCount >= this.maxSprites) return;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw);
      const rx = cyw * halfW, rz = -syw * halfW;
      const fx = -syw * halfL, fz = -cyw * halfL;
      const d = this.spriteVerts;
      let o = this.spriteCount * 54;
      const p0x = cx - rx + fx, p0z = cz - rz + fz;
      const p1x = cx + rx + fx, p1z = cz + rz + fz;
      const p2x = cx + rx - fx, p2z = cz + rz - fz;
      const p3x = cx - rx - fx, p3z = cz - rz - fz;
      const write = (x, y, z, u, v) => {
        d[o++] = x; d[o++] = y; d[o++] = z;
        d[o++] = u; d[o++] = v;
        d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
      };
      write(p0x, cy, p0z, 0, 1); write(p1x, cy, p1z, 1, 1); write(p2x, cy, p2z, 1, 0);
      write(p0x, cy, p0z, 0, 1); write(p2x, cy, p2z, 1, 0); write(p3x, cy, p3z, 0, 0);
      this.spriteCount++;
    }

    _pushBillboard(cx, cy, cz, size, r, g, b, a) {
      if (this.spriteCount >= this.maxSprites) return;
      // Camera right & up extracted from matView rows 0 and 1
      const v = this.matView;
      const rx = v[0] * size, ry = v[4] * size, rz = v[8] * size;
      const ux = v[1] * size, uy = v[5] * size, uz = v[9] * size;
      const d = this.spriteVerts;
      let o = this.spriteCount * 54;
      const write = (x, y, z, u, vv) => {
        d[o++] = x; d[o++] = y; d[o++] = z;
        d[o++] = u; d[o++] = vv;
        d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
      };
      write(cx - rx - ux, cy - ry - uy, cz - rz - uz, 0, 1);
      write(cx + rx - ux, cy + ry - uy, cz + rz - uz, 1, 1);
      write(cx + rx + ux, cy + ry + uy, cz + rz + uz, 1, 0);
      write(cx - rx - ux, cy - ry - uy, cz - rz - uz, 0, 1);
      write(cx + rx + ux, cy + ry + uy, cz + rz + uz, 1, 0);
      write(cx - rx + ux, cy - ry + uy, cz - rz + uz, 0, 0);
      this.spriteCount++;
    }

    _initTraffic() {
      this.traffic = [];
      for (let i = 0; i < 16; i++) {
        this.traffic.push(this._makeTrafficCar(110 + i * 28));
      }
    }

    _makeTrafficCar(sPos) {
      const rnd = Math.random();
      const type = rnd < 0.45 ? 'sedan' : rnd < 0.80 ? 'suv' : 'truck';
      const laneIdx = Math.floor(Math.random() * 4);
      const lat = M.LANE_CENTERS[laneIdx];
      const baseSpeed = type === 'truck' ? 22 + Math.random() * 6 :
                        type === 'suv'   ? 27 + Math.random() * 9 :
                                           30 + Math.random() * 12;
      const col = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
      return {
        type,
        s: sPos,
        laneIdx,
        lat,
        targetLat: lat,
        speed: baseSpeed,
        col,
        length: type === 'truck' ? 8.6 : type === 'suv' ? 4.8 : 4.5,
        width: type === 'truck' ? 2.45 : type === 'suv' ? 2.08 : 1.92,
        nearMissAwarded: false,
        brakeGlow: 0,
      };
    }

    _initParticles() {
      this.particles = [];
      for (let i = 0; i < 180; i++) {
        this.particles.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1, r: 1, g: 1, b: 1, additive: false });
      }
      this._pCursor = 0;
    }

    _spawnParticle(x, y, z, vx, vy, vz, size, maxLife, r, g, b, additive = false) {
      const p = this.particles[this._pCursor];
      this._pCursor = (this._pCursor + 1) % this.particles.length;
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.size = size;
      p.life = maxLife;
      p.maxLife = maxLife;
      p.r = r; p.g = g; p.b = b;
      p.additive = additive;
    }

    // ---- Public Controls ----
    resize() {
      const dprCap = this.quality === 'ultra' ? 2.0 : this.quality === 'high' ? 1.5 : 1.0;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const w = Math.max(320, Math.floor(this.canvas.clientWidth * dpr));
      const h = Math.max(200, Math.floor(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.gl.viewport(0, 0, w, h);
    }

    setCar(key) { if (CARS[key]) this.carKey = key; }
    setTime(key) { if (PRESETS[key]) this.timeKey = key; }
    setMode(mode) { this.mode = mode === 'checkpoint' ? 'checkpoint' : 'endless'; }
    setQuality(q) { this.quality = q; this.resize(); }
    cycleCamera() { this.camMode = (this.camMode + 1) % 4; return this.camMode; }
    toggleHeadlights() { this.headlightsOn = !this.headlightsOn; return this.headlightsOn; }
    setAutoThrottle(v) { this.autoThrottle = !!v; }
    setMuted(m) { this.audio.setMuted(m); }

    startGame() {
      this.audio.unlock();
      this.state = 'playing';
      const p = this.player;
      p.s = 20;
      p.lat = 2.0;
      p.vLat = 0;
      p.speed = 32; // rolling high-energy launch!
      p.yawSlip = 0;
      p.steerAngle = 0;
      p.roll = 0;
      p.pitch = 0;
      p.nitro = 100;
      p.nitroActive = 0;
      p.hp = 100;
      p.invuln = 0;
      p.shake = 0.08;
      if (this.camMode === 3) this.camMode = 0;

      this.stats = {
        score: 0,
        driftScore: 0,
        driftCombo: 1,
        driftTimer: 0,
        nearMisses: 0,
        maxSpeedKmh: 0,
        longestDrift: 0,
        currentDriftDist: 0,
        distanceKm: 0,
        timeLeft: 40,
        checkpoints: 0,
        nextCheckpointS: p.s + 680,
        elapsed: 0,
      };

      // Reset traffic ahead cleanly
      for (let i = 0; i < this.traffic.length; i++) {
        this.traffic[i] = this._makeTrafficCar(p.s + 95 + i * 28);
      }

      this._vibrate(30);
      this.onEvent('start', {});
    }

    togglePause() {
      if (this.state === 'playing') {
        this.state = 'paused';
      } else if (this.state === 'paused') {
        this.state = 'playing';
        this._lastFrame = performance.now();
      }
      return this.state;
    }

    returnToMenu() {
      this.state = 'menu';
      this.player.speed = 42;
      this.player.yawSlip = 0;
      this.player.vLat = 0;
      this.camMode = 0;
    }

    _vibrate(ms) {
      try {
        if (window.AndroidBridge && window.AndroidBridge.vibrate) {
          window.AndroidBridge.vibrate(ms);
        } else if (navigator.vibrate) {
          navigator.vibrate(ms);
        }
      } catch (_) {}
    }

    // ---- Simulation Tick ----
    _update(dt) {
      this._simTime += dt;
      const p = this.player;
      const spec = CARS[this.carKey];
      const maxSpeedMs = spec.maxSpeed / 3.6;

      if (this.state === 'menu') {
        // Gorgeous live autopilot showcase on title screen!
        p.s += p.speed * dt;
        const targetLat = Math.sin(this._simTime * 0.24) * 3.8 + 1.2;
        p.vLat = (targetLat - p.lat) * 2.2;
        p.lat += p.vLat * dt;
        p.speed = M.lerp(p.speed, 48 + Math.sin(this._simTime * 0.3) * 8, dt);
        p.steerAngle = M.lerp(p.steerAngle, -p.vLat * 0.04, dt * 6);
        p.yawSlip = M.lerp(p.yawSlip, -p.vLat * 0.015, dt * 5);
        p.roll = M.lerp(p.roll, p.vLat * 0.012, dt * 5);
        p.pitch = M.lerp(p.pitch, 0.0, dt * 5);
        p.brakeGlow = 0.25 + 0.1 * Math.sin(this._simTime * 2);
        p.wingAngle = 0.08;
        p.nitroActive = 0;
        p.wheelSpin -= (p.speed / 0.38) * dt;
        p.rpm = 0.56 + 0.12 * Math.sin(this._simTime * 0.8);
        p.gear = 4;
        this._syncCarWorldTransform();
        this._updateTraffic(dt, false);
        this._updateParticles(dt);
        this._updateCamera(dt, true);
        this.audio.update(p.speed * 3.6, p.rpm, 0, false, false);
        return;
      }

      if (this.state !== 'playing') {
        this.audio.update(0, 0.15, 0, false, false);
        return;
      }

      this.stats.elapsed += dt;
      if (p.invuln > 0) p.invuln -= dt;

      // Controls
      const rawSteer = (this.input.steerAnalog !== 0)
        ? M.clamp(this.input.steerAnalog, -1, 1)
        : (this.input.right - this.input.left);
      const wantBrake = this.input.brake > 0.1;
      const wantDrift = this.input.drift > 0.1;
      const wantThrottle = (this.input.accel > 0.1) || (this.autoThrottle && !wantBrake);
      const wantNitro = this.input.nitro > 0.1 && p.nitro > 2.0 && !wantBrake;

      // Speed & Nitro physics
      const boostMul = wantNitro ? 1.32 : 1.0;
      const topTarget = maxSpeedMs * boostMul;
      let accel = 0;
      if (wantNitro) {
        p.nitro = Math.max(0, p.nitro - 26 * dt);
        p.nitroActive = M.lerp(p.nitroActive, 1.0, dt * 10);
        accel = spec.accel * 1.45;
      } else {
        p.nitroActive = M.lerp(p.nitroActive, 0.0, dt * 6);
        p.nitro = Math.min(100, p.nitro + (wantDrift ? 14 : 4.2) * spec.nitroRate * dt);
      }

      if (wantThrottle) {
        const speedRatio = p.speed / topTarget;
        const curve = Math.max(0.18, 1.0 - Math.pow(speedRatio, 1.85));
        accel += spec.accel * curve * 0.68;
      }
      if (wantBrake) {
        accel -= 36.0;
      }
      if (wantDrift) {
        accel -= 6.5;
      }
      // Natural aerodynamic drag + rolling resistance
      accel -= 0.0022 * p.speed * p.speed + 1.4;

      // Off-road sandy shoulder drag
      const offRoad = Math.abs(p.lat) > M.ROAD_HALF_WIDTH - 1.1;
      if (offRoad) {
        accel -= 14.0 + Math.abs(p.vLat) * 0.8;
        p.shake = Math.max(p.shake, 0.12);
      }

      p.speed = M.clamp(p.speed + accel * dt, 10.0, topTarget);

      // Steering + RWD Drift slip physics
      const speedNorm = M.clamp(p.speed / 65.0, 0.25, 1.25);
      const driftMul = wantDrift ? 1.55 : 1.0;
      const targetVLat = rawSteer * (14.5 * spec.grip * driftMul) * Math.min(1.1, speedNorm);
      const latResponse = wantDrift ? 3.8 : 7.6;
      p.vLat = M.lerp(p.vLat, targetVLat, Math.min(1, latResponse * dt));

      // Subtle centrifugal pull on sharp highway curves for visceral realism!
      const curvePull = M.trackD2xDs2(p.s) * p.speed * p.speed * 0.18;
      p.lat += (p.vLat - curvePull) * dt;

      // Guardrail hard boundary with spark scrape bounce
      const maxLat = M.ROAD_HALF_WIDTH - 0.95;
      if (Math.abs(p.lat) > maxLat) {
        p.lat = Math.sign(p.lat) * maxLat;
        if (Math.abs(p.vLat) > 2.2) {
          p.shake = Math.max(p.shake, 0.35);
          this._vibrate(25);
          this._spawnSparks(p.worldX + Math.sign(p.lat) * 1.1, p.worldY + 0.5, p.worldZ, 6);
        }
        p.vLat *= -0.35;
        p.speed *= 0.975;
      }

      p.s += p.speed * dt;
      this.stats.distanceKm = p.s / 1000.0;

      const speedKmh = p.speed * 3.6;
      if (speedKmh > this.stats.maxSpeedKmh) this.stats.maxSpeedKmh = speedKmh;

      // Drift angle & scoring
      const slipTarget = wantDrift
        ? -rawSteer * 0.42 - p.vLat * 0.014
        : -p.vLat * 0.013;
      p.yawSlip = M.lerp(p.yawSlip, M.clamp(slipTarget, -0.52, 0.52), Math.min(1, dt * 6.5));
      p.steerAngle = M.lerp(p.steerAngle, -rawSteer * 0.42 - p.yawSlip * 0.48, Math.min(1, dt * 10));

      const driftIntensity = Math.abs(p.yawSlip) * (wantDrift ? 1.8 : 1.0) * M.clamp(speedKmh / 110, 0, 1);
      if (driftIntensity > 0.24 && !offRoad) {
        const pts = Math.round(driftIntensity * speedKmh * 0.48 * dt);
        this.stats.driftScore += pts;
        this.stats.driftTimer = 1.65;
        this.stats.currentDriftDist += p.speed * dt;
        if (this.stats.currentDriftDist > this.stats.longestDrift) {
          this.stats.longestDrift = this.stats.currentDriftDist;
        }
        this.stats.driftCombo = Math.min(8, 1 + Math.floor(this.stats.driftScore / 450));
      } else if (this.stats.driftTimer > 0) {
        this.stats.driftTimer -= dt;
        if (this.stats.driftTimer <= 0 && this.stats.driftScore > 0) {
          const banked = this.stats.driftScore * this.stats.driftCombo;
          this.stats.score += banked;
          this.onEvent('banner', { text: `انجراف +${banked.toLocaleString('en-US')}`, sub: this.stats.driftCombo > 1 ? `×${this.stats.driftCombo} كومبو` : '', tone: 'gold' });
          this.stats.driftScore = 0;
          this.stats.driftCombo = 1;
          this.stats.currentDriftDist = 0;
        }
      }

      // Passive high-speed score flow
      this.stats.score += Math.round((speedKmh * 0.14 + (wantNitro ? 18 : 0)) * dt * 10);

      // Suspension body roll, nose pitch, active aero wing, brake glow
      p.roll = M.lerp(p.roll, -p.vLat * 0.0085 - p.yawSlip * 0.06, dt * 8);
      const targetPitch = wantBrake ? 0.055 : wantNitro ? -0.05 : wantThrottle ? -0.024 : 0;
      p.pitch = M.lerp(p.pitch, targetPitch, dt * 7);
      p.brakeGlow = M.lerp(p.brakeGlow, wantBrake ? 1.0 : wantDrift ? 0.65 : 0.0, dt * 12);
      p.wingAngle = M.lerp(p.wingAngle, wantBrake ? 0.56 : wantNitro ? -0.08 : M.clamp(speedKmh / 350, 0, 1) * 0.16, dt * 9);
      p.wheelSpin -= (p.speed / 0.38) * dt;
      p.shake = Math.max(0, p.shake - dt * 1.4);

      // 6-Speed Automatic Gearbox & RPM simulation
      const gearBounds = [0, 68, 118, 168, 224, 286, 460];
      let newGear = 1;
      for (let g = 1; g <= 6; g++) {
        if (speedKmh >= gearBounds[g - 1]) newGear = g;
      }
      if (newGear !== p.gear) {
        if (newGear > p.gear) this.audio.playGearShift();
        p.gear = newGear;
      }
      const gLo = gearBounds[p.gear - 1];
      const gHi = gearBounds[p.gear];
      p.rpm = M.clamp(0.32 + ((speedKmh - gLo) / (gHi - gLo)) * 0.68, 0.25, 0.99);

      this._syncCarWorldTransform();

      // Emit realistic tire drift smoke, shoulder sand plumes, and nitro exhaust flames!
      this._emitVehicleFX(driftIntensity, offRoad, p.nitroActive);

      // Traffic AI & collisions
      this._updateTraffic(dt, true);
      this._updateParticles(dt);

      // Checkpoint rush countdown mode
      if (this.mode === 'checkpoint') {
        this.stats.timeLeft -= dt;
        if (p.s >= this.stats.nextCheckpointS) {
          this.stats.checkpoints++;
          const bonus = Math.max(11, 20 - Math.floor(this.stats.checkpoints * 0.5));
          this.stats.timeLeft += bonus;
          this.stats.score += 1000 * this.stats.checkpoints;
          this.stats.nextCheckpointS += 680 + this.stats.checkpoints * 60;
          this.audio.playCheckpoint();
          this._vibrate(45);
          this.onEvent('banner', { text: `نقطة عبور! +${bonus} ث`, sub: '+١٠٠٠ نقطة', tone: 'cyan' });
        }
        if (this.stats.timeLeft <= 0) {
          this.stats.timeLeft = 0;
          this._triggerGameOver('time');
        }
      }

      this._updateCamera(dt, false);
      this.audio.update(speedKmh, p.rpm, driftIntensity, wantNitro, true);
    }

    _syncCarWorldTransform() {
      const p = this.player;
      const cx = M.trackX(p.s);
      const cy = M.trackY(p.s);
      const yaw = M.trackYaw(p.s);
      const bank = M.trackBank(p.s);
      const slope = Math.atan(M.trackDyDs(p.s));

      // Lateral vector perpendicular to road tangent
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      p.worldX = cx + rx * p.lat;
      p.worldZ = -p.s + rz * p.lat;
      p.worldY = cy + Math.sin(bank) * p.lat;
      p.heading = yaw;
      p.roadSlope = slope;
      p.roadBank = bank;
    }

    _emitVehicleFX(driftIntensity, offRoad, nitroActive) {
      const p = this.player;
      const totalYaw = p.heading + p.yawSlip;
      const cy = Math.cos(totalYaw), sy = Math.sin(totalYaw);
      const wx = p.worldX, wy = p.worldY, wz = p.worldZ;
      // Rear axle positions
      const rOffX = sy * 1.45, rOffZ = cy * 1.45;
      const lX = -cy * 0.92, lZ = sy * 0.92;

      if (driftIntensity > 0.25 && !offRoad && Math.random() < 0.72) {
        for (const side of [-1, 1]) {
          this._spawnParticle(
            wx + rOffX + lX * side, wy + 0.18, wz + rOffZ + lZ * side,
            (Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6,
            0.55 + Math.random() * 0.45, 0.55 + Math.random() * 0.3,
            0.84, 0.82, 0.80, false
          );
        }
      }

      if (offRoad && Math.random() < 0.85) {
        const sCol = PRESETS[this.timeKey].sand;
        for (const side of [-1, 1]) {
          this._spawnParticle(
            wx + rOffX + lX * side, wy + 0.22, wz + rOffZ + lZ * side,
            (Math.random() - 0.5) * 3.0, 1.4 + Math.random() * 2.5, (Math.random() - 0.5) * 2.5,
            0.85 + Math.random() * 0.75, 0.65 + Math.random() * 0.4,
            sCol[0] * 1.15, sCol[1] * 1.05, sCol[2] * 0.95, false
          );
        }
      }

      if (nitroActive > 0.15) {
        const exX = sy * 2.38, exZ = cy * 2.38;
        for (const side of [-0.39, 0.39]) {
          const sx = wx + exX - cy * side;
          const sz = wz + exZ + sy * side;
          this._spawnParticle(
            sx, wy + 0.38, sz,
            sy * (8 + Math.random() * 6), (Math.random() - 0.5) * 0.6, cy * (8 + Math.random() * 6),
            0.34 + Math.random() * 0.22, 0.12 + Math.random() * 0.08,
            0.22 + Math.random() * 0.3, 0.72, 1.0, true
          );
        }
      }
    }

    _spawnSparks(x, y, z, count) {
      for (let i = 0; i < count; i++) {
        this._spawnParticle(
          x, y, z,
          (Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9,
          0.18 + Math.random() * 0.12, 0.22 + Math.random() * 0.2,
          1.0, 0.72 + Math.random() * 0.25, 0.18, true
        );
      }
    }

    _updateTraffic(dt, checkCollisions) {
      const p = this.player;
      for (let i = 0; i < this.traffic.length; i++) {
        const car = this.traffic[i];
        car.s += car.speed * dt;
        car.lat = M.lerp(car.lat, car.targetLat, dt * 1.8);

        // Respawn smoothly ahead if passed behind player
        if (car.s < p.s - 34) {
          let maxAhead = p.s + 220;
          for (let j = 0; j < this.traffic.length; j++) {
            if (this.traffic[j].s > maxAhead) maxAhead = this.traffic[j].s;
          }
          const nc = this._makeTrafficCar(Math.max(p.s + 210, maxAhead + 24 + Math.random() * 26));
          // Prevent blocking all 4 lanes at the same longitudinal spot
          let busy = 0;
          for (let j = 0; j < this.traffic.length; j++) {
            if (j !== i && Math.abs(this.traffic[j].s - nc.s) < 22 && this.traffic[j].laneIdx === nc.laneIdx) busy++;
          }
          if (busy > 0) nc.s += 28;
          this.traffic[i] = nc;
          continue;
        }

        if (!checkCollisions) continue;

        const ds = Math.abs(car.s - p.s);
        const dl = Math.abs(car.lat - p.lat);
        const hitL = (car.length + 4.4) * 0.44;
        const hitW = (car.width + 1.98) * 0.44;

        // Near-miss exhilarating reward!
        if (!car.nearMissAwarded && ds < 5.6 && dl > hitW && dl < hitW + 1.95 && p.speed > 26) {
          car.nearMissAwarded = true;
          this.stats.nearMisses++;
          const bonus = 250 + Math.round((p.speed * 3.6 - 100) * 1.8);
          this.stats.score += bonus;
          p.nitro = Math.min(100, p.nitro + 12);
          p.shake = Math.max(p.shake, 0.14);
          this.audio.playNearMiss();
          this._vibrate(22);
          this.onEvent('banner', { text: `تجاوز خطير! +${bonus}`, sub: 'نيترو +١٢٪', tone: 'cyan' });
        }

        // Collision check
        if (ds < hitL && dl < hitW && p.invuln <= 0) {
          const relSpeed = Math.abs(p.speed - car.speed);
          const dmg = this.mode === 'endless' ? M.clamp(12 + relSpeed * 0.55, 14, 34) : 0;
          p.hp = Math.max(0, p.hp - dmg);
          p.invuln = 0.85;
          p.speed = Math.max(18, p.speed * 0.58);
          p.vLat = (p.lat < car.lat ? -1 : 1) * 10.5;
          p.shake = 0.65;
          car.brakeGlow = 1.0;
          car.s += 6.5;
          this.stats.driftScore = 0;
          this.stats.driftCombo = 1;
          this.audio.playCrash(Math.min(1, relSpeed / 40 + 0.35));
          this._vibrate(70);
          this._spawnSparks(p.worldX, p.worldY + 0.7, p.worldZ - 1.5, 14);
          this.onEvent('crash', { hp: p.hp });

          if (p.hp <= 0 && this.mode === 'endless') {
            this._triggerGameOver('crash');
          }
        }
      }
    }

    _triggerGameOver(reason) {
      this.state = 'gameover';
      if (this.stats.driftScore > 0) {
        this.stats.score += this.stats.driftScore * this.stats.driftCombo;
        this.stats.driftScore = 0;
      }
      this.onEvent('gameover', { reason, stats: { ...this.stats } });
    }

    _updateParticles(dt) {
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        if (!pt.active) continue;
        pt.life -= dt;
        if (pt.life <= 0) { pt.active = false; continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        if (!pt.additive) pt.size += dt * 1.4;
      }
    }

    _updateCamera(dt, isMenu) {
      const p = this.player;
      const yaw = p.heading + p.yawSlip * 0.25;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const speedNorm = M.clamp((p.speed * 3.6 - 80) / 280, 0, 1);

      let tx, ty, tz, lx, ly, lz, targetFov;

      if (isMenu || this.camMode === 3) {
        // Sweeping cinematic showcase camera orbiting the hypercar!
        const ang = Math.sin(this._simTime * 0.26) * 0.85 + 0.42;
        const dist = 7.4 + Math.cos(this._simTime * 0.19) * 1.1;
        const ox = Math.sin(p.heading + ang) * dist;
        const oz = Math.cos(p.heading + ang) * dist;
        tx = p.worldX + ox;
        ty = p.worldY + 1.85 + Math.sin(this._simTime * 0.31) * 0.35;
        tz = p.worldZ + oz;
        lx = p.worldX - Math.sin(p.heading) * 6.0;
        ly = p.worldY + 0.85;
        lz = p.worldZ - Math.cos(p.heading) * 6.0;
        targetFov = 50;
      } else if (this.camMode === 0) {
        // Dynamic Horizon Chase Cam
        const dist = 7.1 + speedNorm * 1.4 + p.nitroActive * 0.85;
        tx = p.worldX + sy * dist - p.yawSlip * 2.2 * cy;
        ty = p.worldY + 2.35 + speedNorm * 0.22;
        tz = p.worldZ + cy * dist + p.yawSlip * 2.2 * sy;
        lx = p.worldX - sy * 22.0;
        ly = p.worldY + 1.15;
        lz = p.worldZ - cy * 22.0;
        targetFov = 56 + speedNorm * 18 + p.nitroActive * 7.5;
      } else if (this.camMode === 1) {
        // Low Visceral Action Bumper/Tail
        const dist = 5.4 + speedNorm * 0.6;
        tx = p.worldX + sy * dist;
        ty = p.worldY + 1.45;
        tz = p.worldZ + cy * dist;
        lx = p.worldX - sy * 28.0;
        ly = p.worldY + 1.0;
        lz = p.worldZ - cy * 28.0;
        targetFov = 64 + speedNorm * 18 + p.nitroActive * 8;
      } else {
        // Hood / Cockpit View
        tx = p.worldX - sy * 0.25;
        ty = p.worldY + 1.28;
        tz = p.worldZ - cy * 0.25;
        lx = p.worldX - sy * 45.0;
        ly = p.worldY + 1.12;
        lz = p.worldZ - cy * 45.0;
        targetFov = 68 + speedNorm * 14 + p.nitroActive * 6;
      }

      const smooth = isMenu ? 4.5 : (this.camMode === 2 ? 22.0 : 8.8);
      const k = Math.min(1, smooth * dt);
      this.camPos[0] = M.lerp(this.camPos[0], tx, k);
      this.camPos[1] = M.lerp(this.camPos[1], ty, k);
      this.camPos[2] = M.lerp(this.camPos[2], tz, k);
      this.camLook[0] = M.lerp(this.camLook[0], lx, k);
      this.camLook[1] = M.lerp(this.camLook[1], ly, k);
      this.camLook[2] = M.lerp(this.camLook[2], lz, k);
      this.camFov = M.lerp(this.camFov, targetFov, Math.min(1, dt * 6));

      // Subtle camera vibration at 280+ km/h, drift, nitro, or crash shake
      const vib = (p.shake + p.nitroActive * 0.04 + Math.max(0, speedNorm - 0.55) * 0.03) * 0.35;
      const sx = vib > 0.001 ? (Math.random() - 0.5) * vib : 0;
      const sy2 = vib > 0.001 ? (Math.random() - 0.5) * vib : 0;

      const aspect = this.canvas.width / Math.max(1, this.canvas.height);
      M.mat4Perspective(this.matProj, (this.camFov * Math.PI) / 180, aspect, 0.25, 920.0);
      M.mat4LookAt(
        this.matView,
        this.camPos[0] + sx, this.camPos[1] + sy2, this.camPos[2],
        this.camLook[0], this.camLook[1], this.camLook[2],
        0, 1, 0
      );
      M.mat4Multiply(this.matViewProj, this.matProj, this.matView);
      invertMat4(this.matInvViewProj, this.matViewProj);
    }

    // ---- WebGL2 Rendering ----
    _bindCommonEnv(prog, preset) {
      const gl = this.gl;
      const u = prog.u;
      if (u.uCamPos) gl.uniform3fv(u.uCamPos, this.camPos);
      if (u.uSunDir) gl.uniform3fv(u.uSunDir, preset.sunDir);
      if (u.uZenithCol) gl.uniform3fv(u.uZenithCol, preset.zenith);
      if (u.uHorizonCol) gl.uniform3fv(u.uHorizonCol, preset.horizon);
      if (u.uSunCol) gl.uniform3fv(u.uSunCol, preset.sunCol);
      if (u.uAmbientCol) gl.uniform3fv(u.uAmbientCol, preset.ambient);
      if (u.uNightFactor) gl.uniform1f(u.uNightFactor, preset.night);
      if (u.uFogDensity) gl.uniform1f(u.uFogDensity, preset.fog);
      if (u.uTime) gl.uniform1f(u.uTime, this._simTime);
    }

    _drawPbrMesh(mesh, modelMat, paintCol, accentCol, brakeGlow, emissiveBoost, tex = null) {
      const gl = this.gl;
      const u = this.pPbr.u;
      gl.uniformMatrix4fv(u.uModel, false, modelMat);
      gl.uniform3fv(u.uPaintCol, paintCol);
      gl.uniform3fv(u.uAccentCol, accentCol);
      gl.uniform1f(u.uBrakeGlow, brakeGlow);
      gl.uniform1f(u.uEmissiveBoost, emissiveBoost);
      if (tex) {
        gl.uniform1f(u.uUseTex, 1.0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(u.uTex, 0);
      } else {
        gl.uniform1f(u.uUseTex, 0.0);
      }
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    _render() {
      const gl = this.gl;
      const preset = PRESETS[this.timeKey];
      const p = this.player;
      const spec = CARS[this.carKey];

      this._updateRoadBuffer(p.s);
      this._updateTerrainBuffer(p.s);

      gl.clearColor(preset.horizon[0], preset.horizon[1], preset.horizon[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);

      // 1. Atmospheric Sky Dome
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.pSky.program);
      gl.uniformMatrix4fv(this.pSky.u.uInvViewProj, false, this.matInvViewProj);
      this._bindCommonEnv(this.pSky, preset);
      gl.bindVertexArray(this.skyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. Desert Canyon Terrain
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE); // ensures smooth sides regardless of dune curvature
      gl.useProgram(this.pTerrain.program);
      gl.uniformMatrix4fv(this.pTerrain.u.uViewProj, false, this.matViewProj);
      this._bindCommonEnv(this.pTerrain, preset);
      gl.uniform3fv(this.pTerrain.u.uSandCol, preset.sand);
      gl.uniform3fv(this.pTerrain.u.uRockCol, preset.rock);
      gl.bindVertexArray(this.terVao);
      gl.drawElements(gl.TRIANGLES, this.terIdxCount, gl.UNSIGNED_SHORT, 0);

      // 3. PBR Curved Asphalt Highway
      gl.useProgram(this.pRoad.program);
      gl.uniformMatrix4fv(this.pRoad.u.uViewProj, false, this.matViewProj);
      this._bindCommonEnv(this.pRoad, preset);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textures.asphalt);
      gl.uniform1i(this.pRoad.u.uAsphaltTex, 0);
      gl.uniform3f(this.pRoad.u.uCarPos, p.worldX, p.worldY, p.worldZ);
      gl.uniform3f(this.pRoad.u.uCarForward, -Math.sin(p.heading), 0, -Math.cos(p.heading));
      gl.uniform1f(this.pRoad.u.uCarBrake, p.brakeGlow);
      gl.uniform1f(this.pRoad.u.uCarNitro, p.nitroActive);
      gl.uniform1f(this.pRoad.u.uHeadlightsOn, this.headlightsOn ? 1.0 : 0.0);
      gl.uniform1f(this.pRoad.u.uLampSpacing, 38.0);
      gl.bindVertexArray(this.roadVao);
      gl.drawElements(gl.TRIANGLES, this.roadIdxCount, gl.UNSIGNED_SHORT, 0);

      // 4. All PBR 3D Objects (Player Hypercar, Traffic, Gantries, Palms, Rocks, Light Poles, Checkpoints)
      gl.useProgram(this.pPbr.program);
      gl.uniformMatrix4fv(this.pPbr.u.uViewProj, false, this.matViewProj);
      this._bindCommonEnv(this.pPbr, preset);

      const white = [1, 1, 1];
      const dark = [0.1, 0.1, 0.1];

      // Reset sprite queue for shadows + headlight glows + particles
      this.spriteCount = 0;

      // Grounded shadow blob under player hypercar
      this._pushGroundQuad(p.worldX, p.worldY + 0.035, p.worldZ, p.heading + p.yawSlip, 1.55, 2.95, 1, 1, 1, 0.88);

      // Player Hypercar (skip rendering exterior shell in Hood view if too close? No, showing the low sculpted hood looks AWESOME in cockpit view!)
      const carYaw = p.heading + p.yawSlip;
      M.mat4FromTRS(this.matModel, p.worldX, p.worldY + 0.02, p.worldZ, p.roadSlope + p.pitch, carYaw, p.roadBank + p.roll, 1, 1, 1);
      this._drawPbrMesh(this.meshes.hypercarBody, this.matModel, spec.paint, spec.accent, p.brakeGlow, p.nitroActive * 0.8);

      // Active Rear Carbon Wing
      M.mat4FromTRS(this.matChild, 0, 1.01, 2.02, -p.wingAngle, 0, 0, 1, 1, 1);
      M.mat4Multiply(this.matTmp, this.matModel, this.matChild);
      this._drawPbrMesh(this.meshes.hypercarWing, this.matTmp, dark, spec.accent, p.brakeGlow, p.nitroActive * 0.8);

      // 4 Independent Spinning / Steering 5-Spoke Concave Alloy Wheels!
      const wheelPositions = [
        [-0.90, 0.36, -1.42, true],
        [ 0.90, 0.36, -1.42, true],
        [-0.96, 0.39,  1.38, false],
        [ 0.96, 0.39,  1.38, false],
      ];
      for (const [wx, wy, wz, isFront] of wheelPositions) {
        M.mat4FromTRS(this.matChild, wx, wy, wz, p.wheelSpin, isFront ? p.steerAngle : 0, 0, 1, 1, 1);
        M.mat4Multiply(this.matTmp, this.matModel, this.matChild);
        this._drawPbrMesh(isFront ? this.meshes.wheelFront : this.meshes.wheelRear, this.matTmp, spec.paint, spec.accent, p.brakeGlow, 0);
      }

      // Traffic AI Vehicles + Shadows
      for (let i = 0; i < this.traffic.length; i++) {
        const tc = this.traffic[i];
        if (tc.s < p.s - 25 || tc.s > p.s + 360) continue;
        const tcx = M.trackX(tc.s);
        const tcy = M.trackY(tc.s);
        const tyaw = M.trackYaw(tc.s);
        const tbank = M.trackBank(tc.s);
        const tslope = Math.atan(M.trackDyDs(tc.s));
        const wx = tcx + Math.cos(tyaw) * tc.lat;
        const wz = -tc.s - Math.sin(tyaw) * tc.lat;
        const wy = tcy + Math.sin(tbank) * tc.lat;

        this._pushGroundQuad(wx, wy + 0.035, wz, tyaw, tc.width * 0.72, tc.length * 0.62, 1, 1, 1, 0.82);

        M.mat4FromTRS(this.matModel, wx, wy, wz, tslope, tyaw, tbank, 1, 1, 1);
        const mesh = tc.type === 'truck' ? this.meshes.truck : tc.type === 'suv' ? this.meshes.suv : this.meshes.sedan;
        this._drawPbrMesh(mesh, this.matModel, tc.col, white, tc.brakeGlow, 0);
        tc.brakeGlow = Math.max(0, tc.brakeGlow - 0.04);
      }

      // Recycled Roadside Environment Props (Light Poles, Guardrails, Gantries, Oasis Palms, Sandstone Rocks, Solar Towers)
      this._renderRoadsideProps(preset);

      // Checkpoint Laser Arch
      if (this.mode === 'checkpoint') {
        const cs = this.stats.nextCheckpointS;
        if (cs > p.s - 30 && cs < p.s + 420) {
          const cx = M.trackX(cs), cy = M.trackY(cs), yaw = M.trackYaw(cs), bank = M.trackBank(cs);
          M.mat4FromTRS(this.matModel, cx, cy, -cs, 0, yaw, bank, 1, 1, 1);
          const pulse = 0.65 + 0.45 * Math.sin(this._simTime * 7.0);
          this._drawPbrMesh(this.meshes.checkpointArch, this.matModel, dark, [1, 0.75, 0.15], 0, pulse);
          this._drawPbrMesh(this.meshes.checkpointBanner, this.matModel, white, white, 0, 0, this.textures.checkpointBanner);
        }
      }

      // 5. Soft Ground Contact Shadows Pass (normal alpha blend)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(this.pSprite.program);
      gl.uniformMatrix4fv(this.pSprite.u.uViewProj, false, this.matViewProj);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textures.shadowBlob);
      gl.uniform1i(this.pSprite.u.uTex, 0);
      gl.bindVertexArray(this.spriteVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteVerts.subarray(0, this.spriteCount * 54));
      gl.drawArrays(gl.TRIANGLES, 0, this.spriteCount * 6);

      // 6. Smoke & Sand Plume Particles (alpha blend)
      this.spriteCount = 0;
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        if (!pt.active || pt.additive) continue;
        const t = pt.life / pt.maxLife;
        this._pushBillboard(pt.x, pt.y, pt.z, pt.size, pt.r, pt.g, pt.b, t * 0.48);
      }
      if (this.spriteCount > 0) {
        gl.bindTexture(gl.TEXTURE_2D, this.textures.softSprite);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteVerts.subarray(0, this.spriteCount * 54));
        gl.drawArrays(gl.TRIANGLES, 0, this.spriteCount * 6);
      }

      // 7. Additive Glow Sprites (Night Streetlight Halos, Nitro Flames, Crash Sparks!)
      this.spriteCount = 0;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        if (!pt.active || !pt.additive) continue;
        const t = pt.life / pt.maxLife;
        this._pushBillboard(pt.x, pt.y, pt.z, pt.size, pt.r, pt.g, pt.b, t * 0.92);
      }

      // Warm sodium glow halos on roadside streetlights at dusk/night
      if (preset.night > 0.16) {
        const lampSpacing = 38;
        const firstLamp = Math.floor((p.s - 10) / lampSpacing) * lampSpacing;
        for (let s = firstLamp; s < p.s + 260; s += lampSpacing) {
          const cx = M.trackX(s), cy = M.trackY(s), yaw = M.trackYaw(s);
          const rx = Math.cos(yaw), rz = -Math.sin(yaw);
          const glowAlpha = preset.night * 0.52;
          this._pushBillboard(cx - rx * 7.4, cy + 9.8, -s - rz * 7.4, 3.8, 1.0, 0.72, 0.30, glowAlpha);
          this._pushBillboard(cx + rx * 7.4, cy + 9.8, -s + rz * 7.4, 3.8, 1.0, 0.72, 0.30, glowAlpha);
        }
      }

      if (this.spriteCount > 0) {
        gl.bindTexture(gl.TEXTURE_2D, this.textures.softSprite);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteVerts.subarray(0, this.spriteCount * 54));
        gl.drawArrays(gl.TRIANGLES, 0, this.spriteCount * 6);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    _renderRoadsideProps(preset) {
      const p = this.player;
      const white = [1, 1, 1];
      const dark = [0.2, 0.2, 0.2];
      const lampOn = preset.night > 0.18 ? 0.95 * preset.night : 0.0;

      // 1. Curved Highway Streetlights (both sides every 38m)
      const lampSp = 38;
      const sLamp0 = Math.floor((p.s - 20) / lampSp) * lampSp;
      for (let s = sLamp0; s < p.s + 300; s += lampSp) {
        const cx = M.trackX(s), cy = M.trackY(s), yaw = M.trackYaw(s);
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);
        // Left pole pointing inward (+X)
        M.mat4FromTRS(this.matModel, cx - rx * 10.3, cy - 0.1, -s - rz * 10.3, 0, yaw, 0, 1, 1, 1);
        this._drawPbrMesh(this.meshes.lightPole, this.matModel, dark, white, 0, lampOn);
        // Right pole rotated 180° pointing inward (-X)
        M.mat4FromTRS(this.matModel, cx + rx * 10.3, cy - 0.1, -s + rz * 10.3, 0, yaw + Math.PI, 0, 1, 1, 1);
        this._drawPbrMesh(this.meshes.lightPole, this.matModel, dark, white, 0, lampOn);
      }

      // 2. Reflective Guardrail Posts (every 9.5m)
      const grSp = 9.5;
      const sGr0 = Math.floor((p.s - 15) / grSp) * grSp;
      const grLimit = this.quality === 'smooth' ? 140 : 210;
      for (let s = sGr0; s < p.s + grLimit; s += grSp) {
        const cx = M.trackX(s), cy = M.trackY(s), yaw = M.trackYaw(s), slope = Math.atan(M.trackDyDs(s));
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);
        M.mat4FromTRS(this.matModel, cx - rx * 9.8, cy - 0.05, -s - rz * 9.8, slope, yaw, 0, 1, 1, 1);
        this._drawPbrMesh(this.meshes.guardrail, this.matModel, dark, white, 0, preset.night * 0.65);
        M.mat4FromTRS(this.matModel, cx + rx * 9.8, cy - 0.05, -s + rz * 9.8, slope, yaw, 0, 1, 1, 1);
        this._drawPbrMesh(this.meshes.guardrail, this.matModel, dark, white, 0, preset.night * 0.65);
      }

      // 3. Massive Arabic Highway Sign Gantries (every 260m)
      const ganSp = 260;
      const sGan0 = Math.floor((p.s - 25) / ganSp) * ganSp;
      for (let s = sGan0; s < p.s + 380; s += ganSp) {
        if (s < 100) continue;
        const cx = M.trackX(s), cy = M.trackY(s), yaw = M.trackYaw(s), bank = M.trackBank(s);
        const signIdx = Math.abs(Math.floor(s / ganSp)) % this.textures.signs.length;
        M.mat4FromTRS(this.matModel, cx, cy - 0.1, -s, 0, yaw, bank, 1, 1, 1);
        this._drawPbrMesh(this.meshes.gantryFrame, this.matModel, dark, white, 0, 0);
        this._drawPbrMesh(this.meshes.signPanel, this.matModel, white, white, 0, 0, this.textures.signs[signIdx]);
      }

      // 4. Sandstone Boulders / Mesas & Oasis Date Palms
      const propSp = 34;
      const sPr0 = Math.floor((p.s - 20) / propSp) * propSp;
      for (let s = sPr0; s < p.s + 340; s += propSp) {
        const slot = Math.round(s / propSp);
        const cx = M.trackX(s), cy = M.trackY(s);
        const oasisBand = 1.0 - M.smoothstep(0.0, 140.0, Math.abs(((s + 300) % 1200) - 600));

        for (const side of [-1, 1]) {
          const rnd = M.hash2(slot, side * 13.7 + 1.9);
          const dist = 17 + rnd * 34;
          const wx = cx + side * dist;
          const wy = M.desertTerrainHeight(wx, s, cx, cy);
          if (oasisBand > 0.35 && dist < 34) {
            const sc = 0.85 + M.hash2(slot, side + 4.1) * 0.55;
            M.mat4FromTRS(this.matModel, wx, wy - 0.2, -s, 0, rnd * 6.28, (rnd - 0.5) * 0.12, sc, sc, sc);
            this._drawPbrMesh(this.meshes.palmTree, this.matModel, white, white, 0, 0);
          } else if (rnd > 0.25) {
            const sc = 0.9 + rnd * 2.2;
            const syScale = sc * (0.75 + M.hash2(slot, side + 9.3) * 0.9);
            M.mat4FromTRS(this.matModel, wx, wy - 0.4, -s, 0, rnd * 6.28, 0, sc, syScale, sc);
            this._drawPbrMesh(this.meshes.rockMesa, this.matModel, white, white, 0, 0);
          }
        }
      }

      // 5. Distant Iconic Desert Solar Power Tower
      const towerSp = 900;
      const ts = Math.floor((p.s + 180) / towerSp) * towerSp + 420;
      if (ts > p.s && ts < p.s + 680) {
        const cx = M.trackX(ts), cy = M.trackY(ts);
        const side = (Math.floor(ts / towerSp) % 2 === 0) ? 1 : -1;
        const wx = cx + side * 140;
        const wy = M.desertTerrainHeight(wx, ts, cx, cy);
        M.mat4FromTRS(this.matModel, wx, wy - 2.0, -ts, 0, 0, 0, 1.35, 1.35, 1.35);
        this._drawPbrMesh(this.meshes.solarTower, this.matModel, white, white, 0, 1.6);
      }
    }

    _loop(now) {
      const rawDt = (now - this._lastFrame) * 0.001;
      this._lastFrame = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this._fpsFrames++;
      this._fpsTimer += rawDt;
      if (this._fpsTimer >= 0.45) {
        this.fps = Math.round(this._fpsFrames / this._fpsTimer);
        this._fpsFrames = 0;
        this._fpsTimer = 0;
      }

      this._update(dt);
      this._render();

      this._hudTimer += dt;
      if (this._hudTimer >= 0.05) { // 20Hz silky HUD telemetry update (zero layout thrash!)
        this._hudTimer = 0;
        this.onHudUpdate({
          state: this.state,
          mode: this.mode,
          speedKmh: Math.round(this.player.speed * 3.6),
          rpm: this.player.rpm,
          gear: this.player.gear,
          nitro: Math.round(this.player.nitro),
          nitroActive: this.player.nitroActive > 0.25,
          hp: Math.round(this.player.hp),
          score: this.stats.score,
          driftScore: this.stats.driftScore,
          driftCombo: this.stats.driftCombo,
          timeLeft: this.stats.timeLeft,
          distanceKm: this.stats.distanceKm,
          nearMisses: this.stats.nearMisses,
          checkpoints: this.stats.checkpoints,
          fps: this.fps,
          playerS: this.player.s,
          playerLat: this.player.lat,
          traffic: this.traffic,
          yawSlip: this.player.yawSlip,
        });
      }

      this._rafId = requestAnimationFrame(this._loop);
    }

    destroy() {
      cancelAnimationFrame(this._rafId);
    }
  }

  global.MirageEngine = MirageEngine;
  global.MIRAGE_CARS = CARS;
  global.MIRAGE_TIMES = PRESETS;
})(window);
