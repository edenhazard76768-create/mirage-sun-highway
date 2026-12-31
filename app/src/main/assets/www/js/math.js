/* ==========================================================================
   MIRAGE: SUN HIGHWAY — Zero-Allocation Math, Spline & Procedural Noise
   Right-handed coordinates: +X right, +Y up, -Z forward (track distance s = -z)
   ========================================================================== */
(function (global) {
  'use strict';

  const ROAD_HALF_WIDTH = 9.6;     // Total asphalt width 19.2m (4 lanes x 4.0m + shoulders)
  const LANE_WIDTH = 4.0;
  const LANE_CENTERS = [-6.0, -2.0, 2.0, 6.0];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }

  // Deterministic fast hash (0..1)
  function hash1(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  function valueNoise2(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uy = fy * fy * (3.0 - 2.0 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }

  function fbm2(x, y, octaves) {
    let val = 0.0;
    let amp = 0.5;
    let freq = 1.0;
    const n = octaves || 4;
    for (let i = 0; i < n; i++) {
      val += amp * valueNoise2(x * freq, y * freq);
      freq *= 2.03;
      amp *= 0.5;
    }
    return val;
  }

  // Smooth Arabian desert canyon highway centerline
  // Returns lateral X offset and vertical Y elevation as a function of distance s >= 0
  function trackX(s) {
    return (
      Math.sin(s * 0.0021) * 46.0 +
      Math.sin(s * 0.0053 + 1.1) * 18.0 +
      Math.cos(s * 0.00105 - 0.5) * 32.0 - 28.08
    );
  }

  function trackDxDs(s) {
    return (
      Math.cos(s * 0.0021) * 46.0 * 0.0021 +
      Math.cos(s * 0.0053 + 1.1) * 18.0 * 0.0053 -
      Math.sin(s * 0.00105 - 0.5) * 32.0 * 0.00105
    );
  }

  function trackD2xDs2(s) {
    return (
      -Math.sin(s * 0.0021) * 46.0 * 0.0021 * 0.0021 -
      Math.sin(s * 0.0053 + 1.1) * 18.0 * 0.0053 * 0.0053 -
      Math.cos(s * 0.00105 - 0.5) * 32.0 * 0.00105 * 0.00105
    );
  }

  function trackY(s) {
    return (
      Math.sin(s * 0.0031) * 9.5 +
      Math.sin(s * 0.0074 + 2.2) * 3.8 +
      Math.cos(s * 0.0014) * 5.2 - 5.2
    );
  }

  function trackDyDs(s) {
    return (
      Math.cos(s * 0.0031) * 9.5 * 0.0031 +
      Math.cos(s * 0.0074 + 2.2) * 3.8 * 0.0074 -
      Math.sin(s * 0.0014) * 5.2 * 0.0014
    );
  }

  function trackYaw(s) {
    // Heading around Y axis (forward = -Z rotated by yaw -> (-sin(yaw), 0, -cos(yaw)))
    return Math.atan2(-trackDxDs(s), 1.0);
  }

  function trackBank(s) {
    // Subtle realistic banking into sweeping turns
    return clamp(trackD2xDs2(s) * 28.0, -0.095, 0.095);
  }

  // Terrain height around the road for CPU placement of props (matches GLSL shader)
  function desertTerrainHeight(wx, s, centerX, roadH) {
    const dx = Math.abs(wx - centerX);
    // Flat embankment right beside road, smoothly rises to sculpted dunes & mesas
    const flatMask = smoothstep(ROAD_HALF_WIDTH + 1.6, ROAD_HALF_WIDTH + 14.0, dx);
    if (flatMask <= 0.0001) return roadH - 0.12;

    const dune = Math.sin(s * 0.011 + wx * 0.032) * 3.2 +
                 Math.cos(s * 0.0065 - wx * 0.019) * 5.0;
    const ridge = Math.pow(fbm2(wx * 0.010, s * 0.009, 3), 1.6) * 26.0;
    const mesaDist = smoothstep(26.0, 95.0, dx);
    const mesaWave = smoothstep(0.50, 0.80, fbm2(wx * 0.0055 + 3.1, s * 0.0045 + 1.7, 3));
    const mesa = mesaWave * 46.0 * mesaDist;

    // Periodic oasis valley dips for palm trees!
    const oasisBand = 1.0 - smoothstep(0.0, 140.0, Math.abs(((s + 300) % 1200) - 600));
    const oasisFlatten = 1.0 - oasisBand * 0.65 * (1.0 - smoothstep(18.0, 68.0, dx));

    return roadH - 0.15 + (dune * 0.55 + ridge * 0.62 + mesa) * flatMask * oasisFlatten;
  }

  // Column-major 4x4 matrix utilities (zero allocations)
  function mat4Create() {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1.0;
    return m;
  }

  function mat4Identity(out) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1.0;
    return out;
  }

  function mat4Perspective(out, fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1.0;
    out[14] = 2.0 * far * near * nf;
    return out;
  }

  function mat4LookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
    let zx = ex - cx, zy = ey - cy, zz = ez - cz;
    let len = Math.hypot(zx, zy, zz) || 1.0;
    zx /= len; zy /= len; zz /= len;

    let xx = uy * zz - uz * zy;
    let xy = uz * zx - ux * zz;
    let xz = ux * zy - uy * zx;
    len = Math.hypot(xx, xy, xz) || 1.0;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[4] = xy; out[8] = xz;  out[12] = -(xx * ex + xy * ey + xz * ez);
    out[1] = yx; out[5] = yy; out[9] = yz;  out[13] = -(yx * ex + yy * ey + yz * ez);
    out[2] = zx; out[6] = zy; out[10] = zz; out[14] = -(zx * ex + zy * ey + zz * ez);
    out[3] = 0;  out[7] = 0;  out[11] = 0;  out[15] = 1;
    return out;
  }

  function mat4Multiply(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4];
      const b1 = b[i * 4 + 1];
      const b2 = b[i * 4 + 2];
      const b3 = b[i * 4 + 3];
      out[i * 4]     = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      out[i * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      out[i * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      out[i * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
    }
    return out;
  }

  function mat4FromTRS(out, tx, ty, tz, rx, ry, rz, sx, sy, sz) {
    // Rotation order: Y (yaw) -> X (pitch) -> Z (roll)
    const cy = Math.cos(ry), syv = Math.sin(ry);
    const cx = Math.cos(rx), sxv = Math.sin(rx);
    const cz = Math.cos(rz), szv = Math.sin(rz);

    const r00 = cy * cz + syv * sxv * szv;
    const r01 = cz * syv * sxv - cy * szv;
    const r02 = cx * syv;

    const r10 = cx * szv;
    const r11 = cx * cz;
    const r12 = -sxv;

    const r20 = cy * sxv * szv - cz * syv;
    const r21 = syv * szv + cy * cz * sxv;
    const r22 = cy * cx;

    out[0] = r00 * sx; out[4] = r01 * sy; out[8]  = r02 * sz; out[12] = tx;
    out[1] = r10 * sx; out[5] = r11 * sy; out[9]  = r12 * sz; out[13] = ty;
    out[2] = r20 * sx; out[6] = r21 * sy; out[10] = r22 * sz; out[14] = tz;
    out[3] = 0;        out[7] = 0;        out[11] = 0;        out[15] = 1;
    return out;
  }

  function mat4MulPoint(m, x, y, z, out) {
    out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    out[3] = m[3] * x + m[7] * y + m[11] * z + m[15];
    return out;
  }

  global.MMath = {
    ROAD_HALF_WIDTH,
    LANE_WIDTH,
    LANE_CENTERS,
    clamp,
    lerp,
    smoothstep,
    hash1,
    hash2,
    valueNoise2,
    fbm2,
    trackX,
    trackDxDs,
    trackD2xDs2,
    trackY,
    trackDyDs,
    trackYaw,
    trackBank,
    desertTerrainHeight,
    mat4Create,
    mat4Identity,
    mat4Perspective,
    mat4LookAt,
    mat4Multiply,
    mat4FromTRS,
    mat4MulPoint,
  };
})(window);
