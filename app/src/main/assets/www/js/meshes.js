/* ==========================================================================
   MIRAGE: SUN HIGHWAY — Sculpted Procedural 3D PBR Meshes
   Smooth lofted hypercar chassis, canopy, active wing, 5-spoke concave wheels,
   traffic sedans, Arabian 4x4 SUVs, cargo trucks, palms, mesas, light poles,
   overhead highway gantries, guardrails, solar towers & checkpoint gates.
   ========================================================================== */
(function (global) {
  'use strict';

  // Material IDs matching PBR_FS:
  // 0=paint, 1=glass, 2=matte/carbon/rubber, 3=emissive, 4=alloy/chrome, 5=prop, 6=taillight, 7=headlight, 8=caliper
  class MeshBuilder {
    constructor() {
      this.pos = [];
      this.norm = [];
      this.uv = [];
      this.col = [];
      this.idx = [];
    }

    pushVert(x, y, z, nx, ny, nz, u, v, r, g, b, matId) {
      const i = this.pos.length / 3;
      this.pos.push(x, y, z);
      this.norm.push(nx, ny, nz);
      this.uv.push(u, v);
      this.col.push(r, g, b, matId);
      return i;
    }

    addTriFlat(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b, matId, u0 = 0, v0 = 0, u1 = 1, v1 = 0, u2 = 0, v2 = 1) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const i0 = this.pushVert(ax, ay, az, nx, ny, nz, u0, v0, r, g, b, matId);
      const i1 = this.pushVert(bx, by, bz, nx, ny, nz, u1, v1, r, g, b, matId);
      const i2 = this.pushVert(cx, cy, cz, nx, ny, nz, u2, v2, r, g, b, matId);
      this.idx.push(i0, i1, i2);
    }

    addQuadFlat(a, b, c, d, r, g, bcol, matId, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
      this.addTriFlat(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], r, g, bcol, matId, u0, v1, u1, v1, u1, v0);
      this.addTriFlat(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], r, g, bcol, matId, u0, v1, u1, v0, u0, v0);
    }

    addBox(cx, cy, cz, sx, sy, sz, r, g, b, matId, rx = 0, ry = 0, rz = 0) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const corners = [
        [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
        [-hx, -hy,  hz], [hx, -hy,  hz], [hx, hy,  hz], [-hx, hy,  hz],
      ];
      const crx = Math.cos(rx), srx = Math.sin(rx);
      const cry = Math.cos(ry), sry = Math.sin(ry);
      const crz = Math.cos(rz), srz = Math.sin(rz);
      const xf = corners.map(([x, y, z]) => {
        // Z then X then Y
        let x1 = x * crz - y * srz, y1 = x * srz + y * crz, z1 = z;
        let y2 = y1 * crx - z1 * srx, z2 = y1 * srx + z1 * crx;
        let x3 = x1 * cry + z2 * sry, z3 = -x1 * sry + z2 * cry;
        return [x3 + cx, y2 + cy, z3 + cz];
      });
      // Outward CCW faces
      this.addQuadFlat(xf[4], xf[5], xf[6], xf[7], r, g, b, matId); // +Z back
      this.addQuadFlat(xf[1], xf[0], xf[3], xf[2], r, g, b, matId); // -Z front
      this.addQuadFlat(xf[5], xf[1], xf[2], xf[6], r, g, b, matId); // +X right
      this.addQuadFlat(xf[0], xf[4], xf[7], xf[3], r, g, b, matId); // -X left
      this.addQuadFlat(xf[7], xf[6], xf[2], xf[3], r, g, b, matId); // +Y top
      this.addQuadFlat(xf[0], xf[1], xf[5], xf[4], r, g, b, matId); // -Y bottom
    }

    // Smooth lofted cross-sections (each section is array of [x, y, z] points in CCW order around forward axis)
    addLoft(sections, r, g, b, matId, closedLoop = true, capStart = true, capEnd = true, matFn = null) {
      const nSec = sections.length;
      const nPt = sections[0].length;
      const startIdx = this.pos.length / 3;
      const tempNorms = new Array(nSec * nPt).fill(null).map(() => [0, 0, 0]);

      // Build vertex grid first
      for (let i = 0; i < nSec; i++) {
        for (let j = 0; j < nPt; j++) {
          const p = sections[i][j];
          const mid = matFn ? matFn(i, j, p) : matId;
          this.pushVert(p[0], p[1], p[2], 0, 1, 0, j / nPt, i / (nSec - 1), r, g, b, mid);
        }
      }

      const maxJ = closedLoop ? nPt : nPt - 1;
      for (let i = 0; i < nSec - 1; i++) {
        for (let j = 0; j < maxJ; j++) {
          const jn = (j + 1) % nPt;
          const a = i * nPt + j;
          const bIdx = i * nPt + jn;
          const c = (i + 1) * nPt + jn;
          const d = (i + 1) * nPt + j;
          this.idx.push(startIdx + a, startIdx + bIdx, startIdx + c);
          this.idx.push(startIdx + a, startIdx + c, startIdx + d);

          const pa = sections[i][j], pb = sections[i][jn], pc = sections[i + 1][jn], pd = sections[i + 1][j];
          const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
          const vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const addN = (k) => { tempNorms[k][0] += nx; tempNorms[k][1] += ny; tempNorms[k][2] += nz; };
          addN(a); addN(bIdx); addN(c);
          const u2x = pc[0] - pa[0], u2y = pc[1] - pa[1], u2z = pc[2] - pa[2];
          const v2x = pd[0] - pa[0], v2y = pd[1] - pa[1], v2z = pd[2] - pa[2];
          const n2x = u2y * v2z - u2z * v2y, n2y = u2z * v2x - u2x * v2z, n2z = u2x * v2y - u2y * v2x;
          tempNorms[a][0] += n2x; tempNorms[a][1] += n2y; tempNorms[a][2] += n2z;
          tempNorms[c][0] += n2x; tempNorms[c][1] += n2y; tempNorms[c][2] += n2z;
          tempNorms[d][0] += n2x; tempNorms[d][1] += n2y; tempNorms[d][2] += n2z;
        }
      }

      // Normalize smoothed normals
      for (let k = 0; k < tempNorms.length; k++) {
        const n = tempNorms[k];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.norm[(startIdx + k) * 3]     = n[0] / l;
        this.norm[(startIdx + k) * 3 + 1] = n[1] / l;
        this.norm[(startIdx + k) * 3 + 2] = n[2] / l;
      }

      if (closedLoop && capStart) {
        const s0 = sections[0];
        let cx = 0, cy = 0, cz = 0;
        for (const p of s0) { cx += p[0]; cy += p[1]; cz += p[2]; }
        cx /= nPt; cy /= nPt; cz /= nPt;
        for (let j = 0; j < nPt; j++) {
          const p1 = s0[j], p2 = s0[(j + 1) % nPt];
          this.addTriFlat(cx, cy, cz, p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], r, g, b, matId);
        }
      }
      if (closedLoop && capEnd) {
        const sl = sections[nSec - 1];
        let cx = 0, cy = 0, cz = 0;
        for (const p of sl) { cx += p[0]; cy += p[1]; cz += p[2]; }
        cx /= nPt; cy /= nPt; cz /= nPt;
        for (let j = 0; j < nPt; j++) {
          const p1 = sl[j], p2 = sl[(j + 1) % nPt];
          this.addTriFlat(cx, cy, cz, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], r, g, b, matId);
        }
      }
    }

    addCylinder(cx, cy, cz, radTop, radBot, height, segs, r, g, b, matId, axis = 'y') {
      const hh = height * 0.5;
      const secA = [], secB = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        if (axis === 'y') {
          secA.push([cx + ca * radBot, cy - hh, cz + sa * radBot]);
          secB.push([cx + ca * radTop, cy + hh, cz + sa * radTop]);
        } else if (axis === 'x') {
          secA.push([cx - hh, cy + ca * radBot, cz + sa * radBot]);
          secB.push([cx + hh, cy + ca * radTop, cz + sa * radTop]);
        } else {
          secA.push([cx + ca * radBot, cy + sa * radBot, cz - hh]);
          secB.push([cx + ca * radTop, cy + sa * radTop, cz + hh]);
        }
      }
      this.addLoft([secA, secB], r, g, b, matId, true, true, true);
    }

    build(gl) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const bindAttr = (loc, arr, size) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        return buf;
      };

      const vboPos = bindAttr(0, this.pos, 3);
      const vboNorm = bindAttr(1, this.norm, 3);
      const vboUv = bindAttr(2, this.uv, 2);
      const vboCol = bindAttr(3, this.col, 4);

      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(this.idx), gl.STATIC_DRAW);

      gl.bindVertexArray(null);
      return { vao, count: this.idx.length, bufs: [vboPos, vboNorm, vboUv, vboCol, ebo] };
    }
  }

  // Helper: symmetric cross section around Y-Z plane (CCW when looking from -Z toward +Z)
  function carProfile(z, wLow, wMid, wShoulder, wRoof, yFloor, yMid, yShoulder, yRoof) {
    // 12-point sculpted automotive cross-section
    return [
      [-wLow * 0.65, yFloor, z],
      [ wLow * 0.65, yFloor, z],
      [ wLow,        yFloor + 0.08, z],
      [ wMid,        yMid, z],
      [ wShoulder,   yShoulder, z],
      [ wRoof,       yRoof, z],
      [ wRoof * 0.35,yRoof + 0.02, z],
      [-wRoof * 0.35,yRoof + 0.02, z],
      [-wRoof,       yRoof, z],
      [-wShoulder,   yShoulder, z],
      [-wMid,        yMid, z],
      [-wLow,        yFloor + 0.08, z],
    ];
  }

  // 1. ULTRA-SLEEK EXOTIC HYPERCAR (nose points toward -Z!)
  function buildHypercarBody(gl) {
    const m = new MeshBuilder();

    // Main sculpted lower-to-shoulder body loft (low wide stance, sculpted waist, muscular rear haunches)
    const bodySecs = [
      // z,    wLow, wMid, wSh,  wTop, yFl,  yMid, ySh,  yTop
      carProfile(-2.36, 0.72, 0.80, 0.74, 0.56, 0.14, 0.28, 0.39, 0.42), // sharp nose tip
      carProfile(-2.10, 0.90, 0.97, 0.90, 0.72, 0.14, 0.34, 0.50, 0.53), // splitter / headlights
      carProfile(-1.60, 0.96, 1.04, 0.98, 0.78, 0.16, 0.44, 0.66, 0.63), // sculpted front fenders
      carProfile(-1.10, 0.95, 1.02, 0.96, 0.76, 0.16, 0.46, 0.71, 0.66), // cowl / hood crest
      carProfile(-0.50, 0.86, 0.94, 0.90, 0.78, 0.15, 0.45, 0.73, 0.71), // pinched aero waist
      carProfile( 0.25, 0.92, 1.00, 0.96, 0.82, 0.15, 0.48, 0.77, 0.74), // intake opening flare
      carProfile( 0.95, 1.00, 1.10, 1.05, 0.84, 0.16, 0.52, 0.84, 0.78), // wide rear haunches
      carProfile( 1.68, 0.98, 1.08, 1.02, 0.82, 0.18, 0.56, 0.84, 0.78), // rear deck crest
      carProfile( 2.15, 0.92, 1.00, 0.94, 0.76, 0.22, 0.56, 0.79, 0.74), // rear fascia
      carProfile( 2.28, 0.84, 0.90, 0.84, 0.66, 0.26, 0.50, 0.72, 0.68), // tail edge
    ];
    m.addLoft(bodySecs, 0.8, 0.1, 0.1, 0, true, true, true);

    // Sleek teardrop tinted glass cockpit canopy (separate loft sitting flush on body!)
    const canopySecs = [
      carProfile(-1.16, 0.66, 0.68, 0.64, 0.50, 0.62, 0.66, 0.69, 0.70), // windshield base
      carProfile(-0.62, 0.72, 0.72, 0.64, 0.52, 0.68, 0.84, 0.99, 1.06), // A-pillar crest
      carProfile(-0.08, 0.74, 0.73, 0.62, 0.51, 0.70, 0.90, 1.08, 1.14), // roof peak
      carProfile( 0.45, 0.70, 0.68, 0.58, 0.46, 0.71, 0.88, 1.04, 1.10), // rear cabin slope
      carProfile( 1.18, 0.58, 0.56, 0.46, 0.34, 0.73, 0.82, 0.91, 0.93), // louvered engine glass
      carProfile( 1.72, 0.44, 0.42, 0.32, 0.22, 0.74, 0.77, 0.79, 0.79), // fastback tail spine
    ];
    m.addLoft(canopySecs, 0.05, 0.06, 0.08, 1, true, true, true);

    // Painted roof spine strip for crisp exotic look
    m.addBox(0, 1.145, 0.15, 0.62, 0.04, 0.88, 0.8, 0.1, 0.1, 0, 0.02, 0, 0);

    // Carbon-fiber front splitter + side skirts + rear diffuser
    m.addBox(0, 0.145, -2.30, 1.98, 0.05, 0.36, 0.08, 0.085, 0.095, 2);
    m.addBox(-0.98, 0.16, 0.0, 0.14, 0.08, 2.35, 0.08, 0.085, 0.095, 2);
    m.addBox( 0.98, 0.16, 0.0, 0.14, 0.08, 2.35, 0.08, 0.085, 0.095, 2);
    // Aggressive rear diffuser + vertical fins
    m.addBox(0, 0.23, 2.24, 1.66, 0.16, 0.22, 0.06, 0.065, 0.075, 2);
    for (const fx of [-0.62, -0.34, 0.0, 0.34, 0.62]) {
      m.addBox(fx, 0.22, 2.28, 0.035, 0.17, 0.24, 0.08, 0.085, 0.095, 2);
    }

    // Hood air-extracting vents (matte carbon)
    m.addBox(-0.26, 0.645, -1.35, 0.26, 0.025, 0.44, 0.07, 0.07, 0.08, 2, -0.14, 0, 0);
    m.addBox( 0.26, 0.645, -1.35, 0.26, 0.025, 0.44, 0.07, 0.07, 0.08, 2, -0.14, 0, 0);

    // Side air intake scoops (dark carbon depth)
    m.addBox(-0.99, 0.56, 0.48, 0.09, 0.34, 0.72, 0.05, 0.055, 0.06, 2);
    m.addBox( 0.99, 0.56, 0.48, 0.09, 0.34, 0.72, 0.05, 0.055, 0.06, 2);

    // Side aero wing mirrors
    m.addBox(-1.08, 0.74, -0.66, 0.24, 0.09, 0.18, 0.8, 0.1, 0.1, 0, 0, 0.15, 0.08);
    m.addBox( 1.08, 0.74, -0.66, 0.24, 0.09, 0.18, 0.8, 0.1, 0.1, 0, 0, -0.15, -0.08);
    m.addBox(-0.96, 0.71, -0.66, 0.14, 0.04, 0.07, 0.08, 0.08, 0.09, 2);
    m.addBox( 0.96, 0.71, -0.66, 0.14, 0.04, 0.07, 0.08, 0.08, 0.09, 2);

    // Engine deck louver slats
    for (let i = 0; i < 4; i++) {
      m.addBox(0, 0.81 - i * 0.025, 0.98 + i * 0.20, 0.62 - i * 0.04, 0.028, 0.10, 0.06, 0.065, 0.075, 2, 0.12, 0, 0);
    }

    // Quad brushed-titanium exhaust pipes
    for (const ex of [-0.46, -0.32, 0.32, 0.46]) {
      m.addCylinder(ex, 0.38, 2.27, 0.058, 0.058, 0.16, 12, 0.72, 0.74, 0.78, 4, 'z');
      m.addCylinder(ex, 0.38, 2.33, 0.042, 0.042, 0.06, 10, 0.04, 0.04, 0.05, 2, 'z');
    }

    // Full-width curved futuristic LED taillight bar (MatID 6 = intense red glow on brake!)
    m.addBox(0, 0.61, 2.25, 1.76, 0.082, 0.09, 1.0, 0.08, 0.04, 6);
    m.addBox(-0.82, 0.635, 2.18, 0.24, 0.068, 0.14, 1.0, 0.08, 0.04, 6, 0, 0.4, 0);
    m.addBox( 0.82, 0.635, 2.18, 0.24, 0.068, 0.14, 1.0, 0.08, 0.04, 6, 0, -0.4, 0);
    // Center rear fog / F1 rain light
    m.addBox(0, 0.29, 2.32, 0.13, 0.065, 0.05, 1.0, 0.08, 0.04, 6);

    // Razor-sharp angled LED DRL headlights (MatID 7)
    m.addBox(-0.68, 0.50, -2.08, 0.38, 0.052, 0.18, 0.96, 0.98, 1.0, 7, 0.22, 0.28, -0.10);
    m.addBox( 0.68, 0.50, -2.08, 0.38, 0.052, 0.18, 0.96, 0.98, 1.0, 7, 0.22, -0.28, 0.10);

    // Rear license plate holder dark strip
    m.addBox(0, 0.44, 2.26, 0.48, 0.12, 0.04, 0.12, 0.13, 0.15, 2);

    // Rear wing upright pylons (attached to body; active blade is separate mesh so it tilts dynamically!)
    m.addBox(-0.44, 0.89, 1.98, 0.055, 0.24, 0.22, 0.07, 0.075, 0.085, 2, -0.18, 0, 0);
    m.addBox( 0.44, 0.89, 1.98, 0.055, 0.24, 0.22, 0.07, 0.075, 0.085, 2, -0.18, 0, 0);

    return m.build(gl);
  }

  // Active Aero Rear Wing Blade (pivots dynamically during braking/high speed!)
  function buildHypercarWing(gl) {
    const m = new MeshBuilder();
    m.addBox(0, 0.0, 0.0, 1.96, 0.042, 0.32, 0.07, 0.075, 0.085, 2);
    // Wing endplates with glowing accent strip
    m.addBox(-0.98, -0.02, 0.02, 0.032, 0.20, 0.42, 0.08, 0.085, 0.095, 2);
    m.addBox( 0.98, -0.02, 0.02, 0.032, 0.20, 0.42, 0.08, 0.085, 0.095, 2);
    m.addBox(-0.995, -0.02, 0.02, 0.014, 0.03, 0.34, 1.0, 0.72, 0.16, 3);
    m.addBox( 0.995, -0.02, 0.02, 0.014, 0.03, 0.34, 1.0, 0.72, 0.16, 3);
    return m.build(gl);
  }

  // Detailed 5-spoke concave alloy wheel with tire + brake disc + glowing caliper
  function buildWheel(gl, radius = 0.37, width = 0.29) {
    const m = new MeshBuilder();
    // Rubber tire outer ring
    const segs = 20;
    const hw = width * 0.5;
    const rRim = radius * 0.72;
    const outerL = [], outerR = [], innerL = [], innerR = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const cy = Math.cos(a), sz = Math.sin(a);
      outerL.push([-hw, cy * radius, sz * radius]);
      outerR.push([ hw, cy * radius, sz * radius]);
      innerL.push([-hw * 0.95, cy * rRim, sz * rRim]);
      innerR.push([ hw * 0.95, cy * rRim, sz * rRim]);
    }
    m.addLoft([outerL, outerR], 0.06, 0.06, 0.065, 2, true, false, false);
    m.addLoft([innerL, outerL], 0.07, 0.07, 0.075, 2, true, false, false);
    m.addLoft([outerR, innerR], 0.07, 0.07, 0.075, 2, true, false, false);

    // Metallic rim barrel
    m.addCylinder(0, 0, 0, rRim, rRim, width * 0.84, 16, 0.72, 0.75, 0.80, 4, 'x');
    // Recessed dark inner rotor drum
    m.addCylinder(0, 0, 0, rRim * 0.78, rRim * 0.78, width * 0.62, 14, 0.22, 0.22, 0.24, 8, 'x');
    // 5 twin alloy spokes on both faces
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sy = Math.cos(a) * rRim * 0.45;
      const sz = Math.sin(a) * rRim * 0.45;
      m.addBox( hw * 0.78, sy, sz, 0.045, rRim * 0.88, 0.062, 0.82, 0.85, 0.90, 4, a, 0, 0);
      m.addBox(-hw * 0.78, sy, sz, 0.045, rRim * 0.88, 0.062, 0.82, 0.85, 0.90, 4, a, 0, 0);
    }
    // Center lock nut
    m.addCylinder(0, 0, 0, 0.068, 0.068, width * 0.96, 10, 0.95, 0.72, 0.20, 8, 'x');
    return m.build(gl);
  }

  // 2. TRAFFIC EXECUTIVE SEDAN (nose toward -Z)
  function buildSedan(gl) {
    const m = new MeshBuilder();
    const secs = [
      carProfile(-2.22, 0.78, 0.86, 0.82, 0.68, 0.20, 0.42, 0.66, 0.68),
      carProfile(-1.60, 0.86, 0.94, 0.90, 0.76, 0.20, 0.50, 0.76, 0.76),
      carProfile(-0.92, 0.86, 0.94, 0.90, 0.76, 0.20, 0.52, 0.84, 0.84),
      carProfile( 1.25, 0.86, 0.94, 0.90, 0.76, 0.20, 0.54, 0.88, 0.88),
      carProfile( 2.15, 0.82, 0.90, 0.86, 0.72, 0.22, 0.54, 0.84, 0.82),
    ];
    m.addLoft(secs, 0.7, 0.7, 0.7, 0, true, true, true);
    // Cabin glass
    const cab = [
      carProfile(-0.92, 0.74, 0.74, 0.70, 0.56, 0.80, 0.88, 0.92, 0.92),
      carProfile(-0.32, 0.74, 0.72, 0.62, 0.52, 0.84, 1.12, 1.32, 1.38),
      carProfile( 0.72, 0.74, 0.72, 0.62, 0.52, 0.86, 1.14, 1.34, 1.40),
      carProfile( 1.46, 0.72, 0.70, 0.64, 0.54, 0.86, 0.96, 1.00, 1.00),
    ];
    m.addLoft(cab, 0.05, 0.06, 0.08, 1, true, true, true);
    // Roof panel
    m.addBox(0, 1.40, 0.22, 1.08, 0.04, 1.12, 0.7, 0.7, 0.7, 0);
    // Wheels (simple integrated cylinders for traffic draw-call speed!)
    for (const [wx, wz] of [[-0.86, -1.35], [0.86, -1.35], [-0.86, 1.35], [0.86, 1.35]]) {
      m.addCylinder(wx, 0.34, wz, 0.34, 0.34, 0.26, 12, 0.06, 0.06, 0.065, 2, 'x');
      m.addCylinder(wx + (wx > 0 ? 0.05 : -0.05), 0.34, wz, 0.21, 0.21, 0.19, 10, 0.74, 0.76, 0.80, 4, 'x');
    }
    // Headlights & Taillights
    m.addBox(-0.62, 0.58, -2.20, 0.36, 0.11, 0.08, 0.96, 0.98, 1.0, 7);
    m.addBox( 0.62, 0.58, -2.20, 0.36, 0.11, 0.08, 0.96, 0.98, 1.0, 7);
    m.addBox(-0.64, 0.68,  2.14, 0.42, 0.11, 0.08, 1.0, 0.08, 0.04, 6);
    m.addBox( 0.64, 0.68,  2.14, 0.42, 0.11, 0.08, 1.0, 0.08, 0.04, 6);
    return m.build(gl);
  }

  // 3. ARABIAN DESERT 4x4 SUV (bold Land-Cruiser/Patrol highway cruiser!)
  function buildSUV(gl) {
    const m = new MeshBuilder();
    const secs = [
      carProfile(-2.36, 0.92, 1.00, 0.96, 0.82, 0.32, 0.60, 0.92, 0.98),
      carProfile(-1.35, 0.98, 1.06, 1.02, 0.92, 0.32, 0.66, 1.02, 1.08),
      carProfile( 1.95, 0.98, 1.06, 1.02, 0.92, 0.32, 0.68, 1.06, 1.12),
      carProfile( 2.38, 0.94, 1.02, 0.98, 0.88, 0.34, 0.66, 1.02, 1.06),
    ];
    m.addLoft(secs, 0.9, 0.9, 0.9, 0, true, true, true);
    const cab = [
      carProfile(-1.05, 0.88, 0.88, 0.82, 0.76, 1.02, 1.18, 1.24, 1.24),
      carProfile(-0.56, 0.88, 0.86, 0.78, 0.74, 1.08, 1.48, 1.76, 1.84),
      carProfile( 1.96, 0.88, 0.86, 0.78, 0.74, 1.08, 1.48, 1.76, 1.84),
      carProfile( 2.28, 0.86, 0.84, 0.76, 0.70, 1.04, 1.22, 1.28, 1.28),
    ];
    m.addLoft(cab, 0.05, 0.06, 0.08, 1, true, true, true);
    m.addBox(0, 1.85, 0.66, 1.48, 0.06, 2.48, 0.9, 0.9, 0.9, 0);
    // Roof rails
    m.addBox(-0.68, 1.92, 0.68, 0.05, 0.06, 2.1, 0.14, 0.14, 0.16, 2);
    m.addBox( 0.68, 1.92, 0.68, 0.05, 0.06, 2.1, 0.14, 0.14, 0.16, 2);
    // Chrome front grille bar
    m.addBox(0, 0.78, -2.35, 1.26, 0.24, 0.08, 0.82, 0.84, 0.88, 4);
    for (const [wx, wz] of [[-0.96, -1.42], [0.96, -1.42], [-0.96, 1.44], [0.96, 1.44]]) {
      m.addCylinder(wx, 0.43, wz, 0.43, 0.43, 0.30, 12, 0.06, 0.06, 0.065, 2, 'x');
      m.addCylinder(wx + (wx > 0 ? 0.06 : -0.06), 0.43, wz, 0.26, 0.26, 0.20, 10, 0.78, 0.80, 0.84, 4, 'x');
    }
    m.addBox(-0.74, 0.82, -2.34, 0.34, 0.14, 0.08, 0.96, 0.98, 1.0, 7);
    m.addBox( 0.74, 0.82, -2.34, 0.34, 0.14, 0.08, 0.96, 0.98, 1.0, 7);
    m.addBox(-0.76, 0.90,  2.37, 0.38, 0.18, 0.08, 1.0, 0.08, 0.04, 6);
    m.addBox( 0.76, 0.90,  2.37, 0.38, 0.18, 0.08, 1.0, 0.08, 0.04, 6);
    return m.build(gl);
  }

  // 4. HIGHWAY CARGO TRUCK
  function buildTruck(gl) {
    const m = new MeshBuilder();
    // Cab front
    m.addBox(0, 1.38, -2.85, 2.30, 2.08, 2.0, 0.8, 0.8, 0.8, 0);
    m.addBox(0, 1.72, -3.86, 2.05, 0.78, 0.08, 0.05, 0.06, 0.08, 1); // windshield
    m.addBox(0, 0.56, -3.88, 2.34, 0.34, 0.16, 0.14, 0.15, 0.17, 2); // bumper
    // Cargo trailer container
    m.addBox(0, 2.08, 1.45, 2.46, 2.75, 6.20, 0.86, 0.85, 0.82, 5);
    // Accent horizontal stripe on trailer
    m.addBox(-1.24, 1.75, 1.45, 0.04, 0.28, 6.0, 0.85, 0.35, 0.12, 5);
    m.addBox( 1.24, 1.75, 1.45, 0.04, 0.28, 6.0, 0.85, 0.35, 0.12, 5);
    // Underride frame
    m.addBox(0, 0.62, 0.70, 1.9, 0.30, 7.2, 0.10, 0.10, 0.12, 2);
    // 6 heavy wheels
    for (const [wx, wz] of [[-1.08, -2.95], [1.08, -2.95], [-1.08, 1.45], [1.08, 1.45], [-1.08, 3.05], [1.08, 3.05]]) {
      m.addCylinder(wx, 0.50, wz, 0.50, 0.50, 0.38, 12, 0.06, 0.06, 0.065, 2, 'x');
      m.addCylinder(wx + (wx > 0 ? 0.08 : -0.08), 0.50, wz, 0.28, 0.28, 0.25, 10, 0.65, 0.67, 0.70, 4, 'x');
    }
    // Headlights & amber marker lights & taillights
    m.addBox(-0.88, 0.68, -3.90, 0.36, 0.18, 0.08, 1.0, 0.96, 0.86, 7);
    m.addBox( 0.88, 0.68, -3.90, 0.36, 0.18, 0.08, 1.0, 0.96, 0.86, 7);
    m.addBox(-0.92, 0.82, 4.56, 0.44, 0.18, 0.08, 1.0, 0.08, 0.04, 6);
    m.addBox( 0.92, 0.82, 4.56, 0.44, 0.18, 0.08, 1.0, 0.08, 0.04, 6);
    m.addBox(-1.12, 3.38, 4.56, 0.16, 0.14, 0.08, 1.0, 0.55, 0.05, 3);
    m.addBox( 1.12, 3.38, 4.56, 0.16, 0.14, 0.08, 1.0, 0.55, 0.05, 3);
    return m.build(gl);
  }

  // 5. CURVED ARABIAN HIGHWAY LIGHT POLE (arm leans toward +X over road)
  function buildLightPole(gl) {
    const m = new MeshBuilder();
    m.addCylinder(0, 0.4, 0, 0.28, 0.34, 0.8, 8, 0.48, 0.46, 0.44, 5, 'y'); // concrete base
    m.addCylinder(0, 5.2, 0, 0.10, 0.16, 9.6, 8, 0.45, 0.47, 0.50, 4, 'y'); // mast
    m.addBox(1.5, 9.85, 0, 3.2, 0.14, 0.14, 0.45, 0.47, 0.50, 4, 0, 0, 0.08); // curved arm
    m.addBox(2.9, 9.94, 0, 0.95, 0.16, 0.42, 0.22, 0.24, 0.26, 2); // fixture
    m.addBox(2.9, 9.83, 0, 0.78, 0.06, 0.30, 1.0, 0.78, 0.38, 3); // warm sodium LED lamp!
    return m.build(gl);
  }

  // 6. DESERT DATE PALM TREE (curved trunk + layered frond crown)
  function buildPalmTree(gl) {
    const m = new MeshBuilder();
    const segs = 7;
    let prevX = 0, prevY = 0;
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const ny = (i + 1) * 1.12;
      const nx = Math.sin(t * 2.1) * 0.55;
      const r0 = 0.28 - t * 0.09;
      m.addCylinder((prevX + nx) * 0.5, (prevY + ny) * 0.5, 0, r0 * 0.88, r0, 1.24, 7, 0.36, 0.24, 0.14, 5, 'y');
      prevX = nx; prevY = ny;
    }
    const topX = prevX, topY = prevY;
    // Drooping palm fronds radiating outward
    const fronds = 9;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + (i % 2) * 0.18;
      const ca = Math.cos(a), sa = Math.sin(a);
      const len1 = 1.85, len2 = 3.25;
      const lift = (i % 2 === 0) ? 0.85 : 0.40;
      const w = 0.36;
      const px = -sa * w, pz = ca * w;
      const p0 = [topX, topY, 0];
      const p1 = [topX + ca * len1 + px, topY + lift, sa * len1 + pz];
      const p2 = [topX + ca * len1 - px, topY + lift, sa * len1 - pz];
      const p3 = [topX + ca * len2, topY - 0.55 + lift * 0.3, sa * len2];
      const gr = i % 2 === 0 ? 0.19 : 0.14;
      const gg = i % 2 === 0 ? 0.36 : 0.29;
      const gb = i % 2 === 0 ? 0.12 : 0.09;
      m.addTriFlat(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], gr, gg, gb, 5);
      m.addTriFlat(p1[0], p1[1], p1[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], gr * 0.9, gg * 0.95, gb, 5);
      // Backface for solid look from below
      m.addTriFlat(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], gr * 0.8, gg * 0.85, gb, 5);
      m.addTriFlat(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], gr * 0.75, gg * 0.8, gb, 5);
    }
    return m.build(gl);
  }

  // 7. SANDSTONE DESERT ROCK / MESA BOULDER
  function buildRockMesa(gl) {
    const m = new MeshBuilder();
    const layers = [
      { y: -0.4, r: 2.8, sq: 1.0 },
      { y: 1.4,  r: 2.4, sq: 0.94 },
      { y: 3.1,  r: 1.9, sq: 1.08 },
      { y: 4.5,  r: 1.4, sq: 0.90 },
    ];
    const secs = layers.map((L, li) => {
      const pts = [];
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const wob = 0.78 + 0.34 * Math.sin(i * 2.7 + li * 1.4);
        pts.push([Math.cos(a) * L.r * wob * L.sq, L.y, Math.sin(a) * L.r * wob]);
      }
      return pts;
    });
    m.addLoft(secs, 0.36, 0.19, 0.12, 5, true, false, true);
    return m.build(gl);
  }

  // 8. MASSIVE OVERHEAD HIGHWAY SIGN GANTRY (spans across 4-lane highway!)
  function buildGantryFrame(gl) {
    const m = new MeshBuilder();
    const halfSpan = 10.6;
    // Left & right steel truss pillars
    m.addBox(-halfSpan, 4.4, 0, 0.58, 9.2, 0.58, 0.42, 0.44, 0.47, 4);
    m.addBox( halfSpan, 4.4, 0, 0.58, 9.2, 0.58, 0.42, 0.44, 0.47, 4);
    m.addBox(-halfSpan, 0.55, 0, 1.0, 1.2, 1.0, 0.48, 0.45, 0.40, 5);
    m.addBox( halfSpan, 0.55, 0, 1.0, 1.2, 1.0, 0.48, 0.45, 0.40, 5);
    // Horizontal cross truss beams
    m.addBox(0, 8.75, 0, halfSpan * 2.04, 0.34, 0.42, 0.42, 0.44, 0.47, 4);
    m.addBox(0, 7.15, 0, halfSpan * 2.04, 0.34, 0.42, 0.42, 0.44, 0.47, 4);
    // Diagonal truss struts
    for (let x = -halfSpan + 1.5; x < halfSpan - 1.0; x += 2.6) {
      m.addBox(x, 7.95, 0, 0.16, 1.65, 0.22, 0.36, 0.38, 0.42, 4, 0, 0, 0.42);
    }
    return m.build(gl);
  }

  function buildSignPanel(gl, width = 12.6, height = 3.1, yCenter = 7.95) {
    const m = new MeshBuilder();
    const hw = width * 0.5, hh = height * 0.5;
    // Front face facing player (+Z side because player drives toward -Z!)
    m.addQuadFlat([-hw, yCenter - hh, 0.30], [hw, yCenter - hh, 0.30], [hw, yCenter + hh, 0.30], [-hw, yCenter + hh, 0.30], 1, 1, 1, 5, 0, 0, 1, 1);
    // Back metal housing
    m.addBox(0, yCenter, 0.16, width + 0.12, height + 0.12, 0.22, 0.24, 0.26, 0.29, 2);
    return m.build(gl);
  }

  // 9. FUTURISTIC CHECKPOINT LASER ARCH
  function buildCheckpointArch(gl) {
    const m = new MeshBuilder();
    const hw = 10.2;
    m.addBox(-hw, 3.8, 0, 0.85, 8.2, 0.95, 0.14, 0.15, 0.18, 2);
    m.addBox( hw, 3.8, 0, 0.85, 8.2, 0.95, 0.14, 0.15, 0.18, 2);
    // Glowing vertical amber energy strips
    m.addBox(-hw + 0.46, 3.8, 0.38, 0.16, 7.4, 0.20, 1.0, 0.72, 0.12, 3);
    m.addBox( hw - 0.46, 3.8, 0.38, 0.16, 7.4, 0.20, 1.0, 0.72, 0.12, 3);
    // Top crossbar beam
    m.addBox(0, 7.85, 0, hw * 2 + 1.4, 0.58, 1.1, 0.14, 0.15, 0.18, 2);
    m.addBox(0, 7.42, 0.46, hw * 2 - 0.4, 0.16, 0.16, 1.0, 0.74, 0.14, 3);
    return m.build(gl);
  }

  // 10. REFLECTIVE HIGHWAY GUARDRAIL POST + CONTINUOUS W-BEAM
  function buildGuardrailPost(gl) {
    const m = new MeshBuilder();
    m.addBox(0, 0.48, 0, 0.14, 1.05, 0.14, 0.24, 0.26, 0.29, 4);
    m.addBox(0, 0.72, 0, 0.12, 0.34, 10.2, 0.34, 0.36, 0.40, 4); // continuous W-beam rail segment
    // Bright red/amber reflector dot facing approaching traffic (+Z)
    m.addBox(0, 0.92, 0.06, 0.12, 0.16, 0.06, 1.0, 0.42, 0.06, 3);
    return m.build(gl);
  }

  // 11. DISTANT DESERT SOLAR TOWER (iconic Arabian futuristic landmark!)
  function buildSolarTower(gl) {
    const m = new MeshBuilder();
    m.addCylinder(0, 26, 0, 2.2, 4.6, 52, 10, 0.82, 0.81, 0.78, 5, 'y');
    m.addCylinder(0, 56, 0, 3.0, 2.6, 9, 10, 1.0, 0.96, 0.84, 3, 'y'); // glowing molten salt receiver!
    return m.build(gl);
  }

  function createAllMeshes(gl) {
    return {
      hypercarBody: buildHypercarBody(gl),
      hypercarWing: buildHypercarWing(gl),
      wheelFront: buildWheel(gl, 0.36, 0.28),
      wheelRear: buildWheel(gl, 0.39, 0.34),
      sedan: buildSedan(gl),
      suv: buildSUV(gl),
      truck: buildTruck(gl),
      lightPole: buildLightPole(gl),
      palmTree: buildPalmTree(gl),
      rockMesa: buildRockMesa(gl),
      gantryFrame: buildGantryFrame(gl),
      signPanel: buildSignPanel(gl, 13.0, 3.2, 7.95),
      checkpointArch: buildCheckpointArch(gl),
      checkpointBanner: buildSignPanel(gl, 19.6, 2.3, 8.75),
      guardrail: buildGuardrailPost(gl),
      solarTower: buildSolarTower(gl),
    };
  }

  global.MMeshes = { createAllMeshes };
})(window);
