/* ==========================================================================
   MIRAGE: SUN HIGHWAY — High-Resolution Procedural Canvas Textures
   100% offline, instant startup, crisp anisotropic WebGL2 textures
   ========================================================================== */
(function (global) {
  'use strict';

  function createTexFromCanvas(gl, canvas, repeatX, repeatY, mipmaps) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeatX ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeatY ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);

    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) {
      const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
    }
    return tex;
  }

  function makeAsphaltCanvas() {
    const W = 1024;
    const H = 1024;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    // Deep charcoal desert asphalt base
    ctx.fillStyle = '#2a2b2f';
    ctx.fillRect(0, 0, W, H);

    // Subtle aggregate grain noise (fast pixel buffer write)
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    let seed = 48271;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const u = x / W;
        // Darker polished rubber wear tracks in all 4 lanes
        const laneCenters = [0.1875, 0.3958, 0.6042, 0.8125];
        let wear = 0;
        for (let l = 0; l < 4; l++) {
          const dl = Math.abs(u - laneCenters[l]);
          const t1 = Math.exp(-Math.pow((dl - 0.042) / 0.022, 2));
          const t2 = Math.exp(-Math.pow((dl + 0.042) / 0.022, 2));
          wear += (t1 + t2) * 0.5;
        }
        // Subtle warm desert dust on outer edges
        const edgeDust = Math.pow(Math.max(0, Math.abs(u - 0.5) - 0.37) / 0.13, 1.8);
        const grit = (rnd() - 0.5) * 26;
        const speck = rnd() > 0.985 ? 24 : 0;

        let r = 46 - wear * 12 + grit + speck + edgeDust * 46;
        let g = 46 - wear * 12 + grit + speck + edgeDust * 34;
        let b = 50 - wear * 10 + grit + speck + edgeDust * 18;

        d[i]     = Math.max(14, Math.min(255, r));
        d[i + 1] = Math.max(14, Math.min(255, g));
        d[i + 2] = Math.max(16, Math.min(255, b));
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle tar repair seams
    ctx.strokeStyle = 'rgba(18, 18, 22, 0.55)';
    ctx.lineWidth = 3;
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      const sx = (0.14 + k * 0.17) * W;
      ctx.moveTo(sx, 0);
      for (let y = 0; y <= H; y += 64) {
        ctx.lineTo(sx + Math.sin(y * 0.02 + k * 2.1) * 18, y);
      }
      ctx.stroke();
    }

    // Outer shoulder concrete-sand border lines (road width 19.2m -> shoulders 1.6m each side)
    // Shoulder ratio: 1.6 / 19.2 = 0.0833
    const leftEdge = Math.round(W * 0.0833);
    const rightEdge = Math.round(W * (1 - 0.0833));

    // Crisp solid white outer lane lines
    ctx.fillStyle = '#e7e4dc';
    ctx.fillRect(leftEdge - 6, 0, 12, H);
    ctx.fillRect(rightEdge - 6, 0, 12, H);

    // Amber rumble strips right outside outer white line
    ctx.fillStyle = 'rgba(215, 165, 65, 0.72)';
    for (let y = 0; y < H; y += 32) {
      ctx.fillRect(leftEdge - 28, y, 16, 14);
      ctx.fillRect(rightEdge + 12, y, 16, 14);
    }

    // Center double yellow Arabian highway line
    ctx.fillStyle = '#efb336';
    ctx.fillRect(W * 0.5 - 12, 0, 8, H);
    ctx.fillRect(W * 0.5 + 4, 0, 8, H);

    // Subtle reflective cat-eye dots along center & lane dividers
    const laneDivs = [W * (0.0833 + 0.2083), W * (0.5 + 0.2083)];
    ctx.fillStyle = '#e6e8ec';
    for (const lx of laneDivs) {
      for (let y = 0; y < H; y += 170) {
        ctx.fillRect(lx - 5, y, 10, 84);
      }
      ctx.fillStyle = '#ffd56b';
      for (let y = 122; y < H; y += 170) {
        ctx.fillRect(lx - 5, y, 10, 10);
      }
      ctx.fillStyle = '#e6e8ec';
    }

    return c;
  }

  function makeHighwaySignCanvas(titleAr, subtitleAr, distEn, bgColor) {
    const W = 1024;
    const H = 256;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    ctx.fillStyle = bgColor || '#0c5c39';
    ctx.fillRect(0, 0, W, H);

    // Subtle brushed metallic sheen gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Outer white highway sign border
    ctx.strokeStyle = '#f2f5f3';
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, W - 32, H - 32);

    // Vertical divider
    ctx.fillStyle = 'rgba(242,245,243,0.45)';
    ctx.fillRect(250, 42, 4, H - 84);

    // Distance badge left
    ctx.fillStyle = '#f6c744';
    ctx.font = 'bold 64px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(distEn, 134, H * 0.44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillText('KM / كم', 134, H * 0.72);

    // Arabic title right
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 70px "Segoe UI", "Noto Sans Arabic", Tahoma, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(titleAr, W - 48, H * 0.40);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '600 36px "Segoe UI", "Noto Sans Arabic", Tahoma, Arial, sans-serif';
    ctx.fillText(subtitleAr, W - 48, H * 0.72);

    // Clean lane arrows tucked left of Arabic subtitle (zero text overlap)
    ctx.fillStyle = '#f6c744';
    for (const ax of [312, 362]) {
      ctx.beginPath();
      ctx.moveTo(ax, H * 0.80);
      ctx.lineTo(ax - 14, H * 0.62);
      ctx.lineTo(ax + 14, H * 0.62);
      ctx.closePath();
      ctx.fill();
    }

    return c;
  }

  function makeSoftSpriteCanvas() {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.72)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.22)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return c;
  }

  function makeShadowBlobCanvas() {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, S / 2);
    g.addColorStop(0.0, 'rgba(0,0,0,0.88)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.58)');
    g.addColorStop(0.84, 'rgba(0,0,0,0.16)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return c;
  }

  function makeCheckpointBannerCanvas() {
    const W = 1024;
    const H = 192;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, '#ff6d00');
    grad.addColorStop(0.5, '#ffbe0b');
    grad.addColorStop(1, '#ff6d00');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Racing chevrons
    ctx.fillStyle = 'rgba(15, 18, 25, 0.85)';
    ctx.fillRect(0, 18, W, H - 36);

    // Diagonal hazard ticks on edges
    ctx.fillStyle = '#ffbe0b';
    for (let x = 0; x < W; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x + 12, 18);
      ctx.lineTo(x - 12, 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x, H - 18, 22, 18);
    }

    ctx.fillStyle = '#ffe58f';
    ctx.font = 'bold 74px "Segoe UI", "Noto Sans Arabic", Tahoma, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CHECKPOINT · نقطة عبور', W * 0.5, H * 0.52);
    return c;
  }

  function createAllTextures(gl) {
    return {
      asphalt: createTexFromCanvas(gl, makeAsphaltCanvas(), false, true, true),
      softSprite: createTexFromCanvas(gl, makeSoftSpriteCanvas(), false, false, false),
      shadowBlob: createTexFromCanvas(gl, makeShadowBlobCanvas(), false, false, false),
      signs: [
        createTexFromCanvas(gl, makeHighwaySignCanvas('طريق الشمس السريع', 'العُلا · واحة السراب', '45', '#0b5c39'), false, false, true),
        createTexFromCanvas(gl, makeHighwaySignCanvas('ممر الكثبان الذهبية', 'منطقة انعطاف سريع', '12', '#10497d'), false, false, true),
        createTexFromCanvas(gl, makeHighwaySignCanvas('نهاية الوادي', 'جسر الواحة السريع', '80', '#0b5c39'), false, false, true),
      ],
      checkpointBanner: createTexFromCanvas(gl, makeCheckpointBannerCanvas(), false, false, true),
    };
  }

  global.MTextures = { createAllTextures };
})(window);
