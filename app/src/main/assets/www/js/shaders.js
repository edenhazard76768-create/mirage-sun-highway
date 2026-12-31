/* ==========================================================================
   MIRAGE: SUN HIGHWAY — Photorealistic WebGL2 (GLSL ES 3.00) Shaders
   Features:
   - Rayleigh + Mie atmospheric sky dome, volumetric sun halo, moon, stars, FBM clouds
   - PBR clearcoat automotive paint, Fresnel sky reflections, dynamic headlights
   - High-detail asphalt with wet dusk sheen, dynamic sodium lamp pools & red brake glow
   - Layered sandstone canyon terrain with triplanar-style rock strata & aerial fog
   - ACES Filmic tone mapping + subtle anti-banding dither in every shader
   ========================================================================== */
(function (global) {
  'use strict';

  const COMMON_GLSL = /* glsl */ `
    vec3 acesToneMap(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
        mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
      for (int i = 0; i < 4; i++) {
        v += a * noise2(p);
        p = rot * p * 2.04 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }

    vec3 computeSkyColor(vec3 dir, vec3 sunDir, vec3 zenithCol, vec3 horizonCol, vec3 sunCol, float nightFactor, float time) {
      float h = clamp(dir.y, -0.15, 1.0);
      float grad = pow(1.0 - clamp(h, 0.0, 1.0), 2.35);
      vec3 col = mix(zenithCol, horizonCol, grad);

      // Warm Mie scattering around the sun direction
      float sunDot = max(dot(dir, sunDir), 0.0);
      float mieWide = pow(sunDot, 5.5) * (0.34 - 0.24 * nightFactor);
      float mieTight = pow(sunDot, 56.0) * (0.68 - 0.48 * nightFactor);
      float sunDisk = smoothstep(0.9988, 0.9995, sunDot) * (1.0 - nightFactor * 0.94);
      col += sunCol * (mieWide + mieTight);
      col += mix(sunCol, vec3(1.0, 0.96, 0.88), 0.55) * sunDisk * 4.2;

      // Subtle atmospheric desert dust belt right on horizon
      float dustBand = exp(-abs(h - 0.018) * 16.0);
      col = mix(col, horizonCol * (1.04 - 0.22 * nightFactor) + sunCol * mieWide * 0.30, dustBand * 0.36);

      // Volumetric lit wispy clouds
      if (dir.y > 0.03) {
        vec2 cloudUV = dir.xz / (dir.y + 0.14) * 1.15 + vec2(time * 0.012, time * 0.004);
        float c1 = fbm(cloudUV);
        float c2 = fbm(cloudUV * 2.1 - vec2(time * 0.008, 0.0));
        float cloud = smoothstep(0.46, 0.78, c1 * 0.72 + c2 * 0.38);
        float fade = smoothstep(0.03, 0.20, dir.y) * smoothstep(0.96, 0.42, dir.y);
        vec3 cloudLit = mix(horizonCol * 1.25, sunCol * 1.35, pow(sunDot, 3.0) * 0.75 + 0.12);
        vec3 cloudDark = mix(zenithCol * 0.85, horizonCol * 0.55, 0.42);
        vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.32, 0.78, c2 + pow(sunDot, 2.0) * 0.35));
        col = mix(col, cloudCol, cloud * fade * (0.68 - 0.36 * nightFactor));
      }

      // Night moon + crisp stars (only visible at deep dusk/night!)
      float nightVis = smoothstep(0.42, 0.78, nightFactor);
      if (nightVis > 0.01 && dir.y > 0.0) {
        vec3 moonDir = normalize(vec3(0.36, 0.34, -0.87));
        float mDot = dot(dir, moonDir);
        float moon = smoothstep(0.9990, 0.9994, mDot);
        float crescentCut = smoothstep(0.9991, 0.9995, dot(dir, normalize(moonDir + vec3(0.016, 0.007, 0.0))));
        float moonMask = max(moon - crescentCut, 0.0);
        col += vec3(0.92, 0.96, 1.0) * moonMask * 2.6 * nightVis;
        col += vec3(0.28, 0.40, 0.65) * pow(max(mDot, 0.0), 18.0) * 0.32 * nightVis;

        vec2 starGrid = floor(dir.xz / max(dir.y + 0.25, 0.25) * 180.0);
        float starRnd = hash12(starGrid);
        float starVis = smoothstep(0.9945, 0.9998, starRnd);
        float twinkle = 0.65 + 0.35 * sin(time * 3.0 + starRnd * 90.0);
        float starFade = smoothstep(0.04, 0.28, dir.y);
        col += vec3(0.85, 0.92, 1.0) * starVis * twinkle * starFade * nightVis * 1.25;
      }

      return col;
    }

    vec3 applyFinish(vec3 hdr, vec2 fragCoord) {
      vec3 mapped = acesToneMap(hdr);
      vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
      // Subtle triangular anti-banding dither
      float d = (hash12(fragCoord) - 0.5) * (1.0 / 255.0);
      return clamp(srgb + d, 0.0, 1.0);
    }
  `;

  /* ---------------- 1. ATMOSPHERIC SKY DOME ---------------- */
  const SKY_VS = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform mat4 uInvViewProj;
    out vec3 vDir;
    void main() {
      vec4 clip = vec4(aPos, 1.0, 1.0);
      vec4 farPos = uInvViewProj * clip;
      vDir = farPos.xyz / farPos.w;
      gl_Position = vec4(aPos, 0.9999, 1.0);
    }
  `;

  const SKY_FS = /* glsl */ `#version 300 es
    precision highp float;
    in vec3 vDir;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uZenithCol;
    uniform vec3 uHorizonCol;
    uniform vec3 uSunCol;
    uniform float uNightFactor;
    uniform float uTime;
    out vec4 outColor;
    ${COMMON_GLSL}
    void main() {
      vec3 dir = normalize(vDir - uCamPos);
      vec3 sky = computeSkyColor(dir, uSunDir, uZenithCol, uHorizonCol, uSunCol, uNightFactor, uTime);
      outColor = vec4(applyFinish(sky, gl_FragCoord.xy), 1.0);
    }
  `;

  /* ---------------- 2. PBR ASPHALT HIGHWAY ---------------- */
  const ROAD_VS = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec2 aUv; // x: -1..1 across road, y: world distance s
    uniform mat4 uViewProj;
    out vec3 vWorldPos;
    out vec3 vNorm;
    out vec2 vUv;
    void main() {
      vWorldPos = aPos;
      vNorm = aNorm;
      vUv = aUv;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `;

  const ROAD_FS = /* glsl */ `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNorm;
    in vec2 vUv;
    uniform sampler2D uAsphaltTex;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uZenithCol;
    uniform vec3 uHorizonCol;
    uniform vec3 uSunCol;
    uniform vec3 uAmbientCol;
    uniform float uNightFactor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform vec3 uCarPos;
    uniform vec3 uCarForward;
    uniform float uCarBrake;
    uniform float uCarNitro;
    uniform float uHeadlightsOn;
    uniform float uLampSpacing;
    out vec4 outColor;
    ${COMMON_GLSL}
    void main() {
      float u = vUv.x * 0.5 + 0.5;
      float s = vUv.y;
      vec3 texCol = texture(uAsphaltTex, vec2(u, s * 0.042)).rgb;
      vec3 albedo = pow(texCol, vec3(2.2));

      // Micro asphalt grain normal perturbation for sparkling sun specular
      float g1 = noise2(vec2(u * 48.0, s * 1.8));
      float g2 = noise2(vec2(u * 130.0, s * 4.5));
      float grain = (g1 * 0.6 + g2 * 0.4) - 0.5;
      vec3 N = normalize(vNorm + vec3(grain * 0.055, 0.0, (g2 - 0.5) * 0.045));
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);

      // Wet sheen patch variation (more pronounced at night/dusk for hyper-realistic reflections)
      float wetNoise = fbm(vec2(u * 5.2, s * 0.032));
      float wetMask = smoothstep(0.42, 0.72, wetNoise) * (0.28 + 0.58 * uNightFactor);
      float roughness = mix(0.66 - 0.16 * g1, 0.14, wetMask);
      float shininess = mix(22.0, 260.0, 1.0 - roughness);

      // Direct sunlight + ambient sky bounce
      float NdotL = max(dot(N, L), 0.0);
      float sunVis = (1.0 - uNightFactor * 0.88);
      vec3 diffuse = albedo * (uAmbientCol * 1.05 + uSunCol * NdotL * 1.25 * sunVis);

      // Specular sun ribbon across asphalt
      float specPow = pow(max(dot(N, H), 0.0), shininess) * mix(0.32, 1.9, wetMask);
      vec3 spec = uSunCol * specPow * (0.45 + 0.55 * sunVis);

      // Fresnel sky reflection on wet highway
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      vec3 R = reflect(-V, N);
      vec3 skyRefl = computeSkyColor(normalize(vec3(R.x, max(R.y, 0.02), R.z)), uSunDir, uZenithCol, uHorizonCol, uSunCol, uNightFactor, uTime);
      vec3 refl = skyRefl * fresnel * mix(0.18, 0.82, wetMask);

      // Dynamic highway streetlights pools along both shoulders
      float lampPhase = mod(s, uLampSpacing);
      float lampDistZ = min(lampPhase, uLampSpacing - lampPhase);
      float edgeDist = abs(vUv.x);
      float edgeFall = exp(-pow(max(0.0, 0.92 - edgeDist), 2.0) * 5.5);
      float lampPool = exp(-lampDistZ * lampDistZ * 0.011) * (0.35 + 1.15 * edgeFall);
      float lampIntensity = smoothstep(0.18, 0.72, uNightFactor) * 1.65;
      vec3 lampColor = vec3(1.0, 0.74, 0.36);
      vec3 lampLight = lampColor * lampPool * lampIntensity * (albedo * 1.9 + 0.22 * wetMask);

      // Player car twin LED headlights projected down the curved highway
      vec3 toFrag = vWorldPos - uCarPos;
      float fwdDist = dot(toFrag, uCarForward);
      vec3 sideAxis = normalize(vec3(-uCarForward.z, 0.0, uCarForward.x));
      float latDist = dot(toFrag, sideAxis);
      vec3 carLight = vec3(0.0);
      if (uHeadlightsOn > 0.5 && fwdDist > 0.5 && fwdDist < 90.0) {
        float beamL = exp(-pow(latDist + 0.82, 2.0) / (0.65 + fwdDist * 0.055));
        float beamR = exp(-pow(latDist - 0.82, 2.0) / (0.65 + fwdDist * 0.055));
        float distFade = smoothstep(0.5, 3.2, fwdDist) * exp(-fwdDist * 0.032);
        float beam = (beamL + beamR) * distFade * (0.28 + 1.05 * uNightFactor);
        carLight += vec3(0.90, 0.96, 1.0) * beam * (albedo * 2.2 + 0.14);
      }

      // Silky soft red taillight / brake bounce glow directly behind the player car
      float tailZ = -fwdDist; // positive behind the car
      if (tailZ > 1.2 && tailZ < 16.0) {
        float tailLat = exp(-latDist * latDist * 0.55);
        float tailFront = smoothstep(1.2, 2.8, tailZ);
        float tailBack = exp(-(tailZ - 2.4) * 0.28) * smoothstep(16.0, 9.0, tailZ);
        float tailAmp = (0.22 + 0.88 * uCarBrake) * (0.20 + 0.82 * uNightFactor);
        carLight += vec3(1.0, 0.07, 0.03) * tailLat * tailFront * tailBack * tailAmp * (0.28 + 0.65 * wetMask);
      }

      // Nitro blue plasma underglow bounce on asphalt (soft radial falloff)
      if (uCarNitro > 0.05 && tailZ > 0.2 && tailZ < 9.5) {
        float nLat = exp(-latDist * latDist * 0.85);
        float nFade = smoothstep(0.2, 2.1, tailZ) * exp(-(tailZ - 1.5) * 0.36) * smoothstep(9.5, 5.5, tailZ);
        carLight += vec3(0.16, 0.68, 1.0) * nLat * nFade * uCarNitro * 1.05;
      }

      // Crisp shoulder rumble strip micro highlight near road edge
      float rumble = smoothstep(0.84, 0.87, edgeDist) * (1.0 - smoothstep(0.91, 0.93, edgeDist));
      float rumbleMod = step(0.5, fract(s * 0.42));
      diffuse += vec3(0.08, 0.07, 0.06) * rumble * rumbleMod * (1.0 - uNightFactor * 0.6);

      vec3 col = diffuse + spec + refl + lampLight + carLight;

      // Subtle atmospheric perspective aerial fog fading seamlessly into horizon
      float camDist = length(uCamPos - vWorldPos);
      float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity, 1.38));
      vec3 fogDir = normalize(vWorldPos - uCamPos);
      float sunDot = max(dot(fogDir, uSunDir), 0.0);
      vec3 fogCol = mix(uHorizonCol, uSunCol * 1.15, pow(sunDot, 4.0) * (0.58 - 0.45 * uNightFactor));
      col = mix(col, fogCol, clamp(fogAmt, 0.0, 1.0));

      outColor = vec4(applyFinish(col, gl_FragCoord.xy), 1.0);
    }
  `;

  /* ---------------- 3. DESERT CANYON TERRAIN ---------------- */
  const TERRAIN_VS = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec2 aMeta; // x: abs distance from road center, y: road elevation
    uniform mat4 uViewProj;
    out vec3 vWorldPos;
    out vec3 vNorm;
    out vec2 vMeta;
    void main() {
      vWorldPos = aPos;
      vNorm = aNorm;
      vMeta = aMeta;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `;

  const TERRAIN_FS = /* glsl */ `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNorm;
    in vec2 vMeta;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uHorizonCol;
    uniform vec3 uSunCol;
    uniform vec3 uAmbientCol;
    uniform vec3 uSandCol;
    uniform vec3 uRockCol;
    uniform float uNightFactor;
    uniform float uFogDensity;
    uniform float uTime;
    out vec4 outColor;
    ${COMMON_GLSL}
    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);

      float relH = vWorldPos.y - vMeta.y;
      float slope = 1.0 - clamp(N.y, 0.0, 1.0);

      // Multi-scale desert sand ripple & sandstone cliff strata
      float microRipple = sin(vWorldPos.x * 2.1 + vWorldPos.z * 0.9 + fbm(vWorldPos.xz * 0.06) * 6.0) * 0.5 + 0.5;
      float strataNoise = fbm(vec2(vWorldPos.y * 0.28, (vWorldPos.x + vWorldPos.z) * 0.015));
      float strataBand = smoothstep(0.28, 0.72, sin(vWorldPos.y * 1.15 + strataNoise * 4.5) * 0.5 + 0.5);

      vec3 sand = uSandCol * (0.90 + 0.16 * microRipple);
      vec3 rock = mix(uRockCol * 0.72, uRockCol * 1.24, strataBand);

      float rockBlend = smoothstep(0.16, 0.42, slope) + smoothstep(16.0, 34.0, relH) * 0.45;
      rockBlend = clamp(rockBlend, 0.0, 1.0);
      vec3 albedo = mix(sand, rock, rockBlend);

      // Gravelly desert shoulder darkening right next to road
      float shoulder = 1.0 - smoothstep(10.0, 17.5, vMeta.x);
      albedo = mix(albedo, uRockCol * 0.62, shoulder * 0.48);

      // Soft warm diffuse + cool shadow sky bounce + sand glint specular
      float NdotL = max(dot(N, L), 0.0);
      float wrap = max((dot(N, L) + 0.35) / 1.35, 0.0);
      float sunVis = 1.0 - uNightFactor * 0.88;
      vec3 col = albedo * (uAmbientCol * (0.85 + 0.25 * N.y) + uSunCol * (NdotL * 0.95 + wrap * 0.35) * sunVis);

      // Quartz sand sparkle along dune crests facing sun
      float sparkle = pow(max(dot(N, H), 0.0), 36.0) * (1.0 - rockBlend) * 0.22 * sunVis;
      col += uSunCol * sparkle;

      // Embankment AO darkening right along the highway barrier
      col *= 1.0 - 0.18 * (1.0 - smoothstep(9.5, 13.5, vMeta.x));

      // Aerial perspective matching road & sky dome
      float camDist = length(uCamPos - vWorldPos);
      float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity, 1.35));
      vec3 fogDir = normalize(vWorldPos - uCamPos);
      float sunDot = max(dot(fogDir, uSunDir), 0.0);
      vec3 fogCol = mix(uHorizonCol, uSunCol * 1.15, pow(sunDot, 4.0) * (0.58 - 0.45 * uNightFactor));
      col = mix(col, fogCol, clamp(fogAmt, 0.0, 1.0));

      outColor = vec4(applyFinish(col, gl_FragCoord.xy), 1.0);
    }
  `;

  /* ---------------- 4. PBR CLEARCOAT VEHICLES & PROPS ---------------- */
  const PBR_VS = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec2 aUv;
    layout(location = 3) in vec4 aColor; // rgb = vertex tint (optional), a = matId (0..5)
    uniform mat4 uModel;
    uniform mat4 uViewProj;
    out vec3 vWorldPos;
    out vec3 vNorm;
    out vec2 vUv;
    out vec4 vColor;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNorm = mat3(uModel) * aNorm;
      vUv = aUv;
      vColor = aColor;
      gl_Position = uViewProj * wp;
    }
  `;

  const PBR_FS = /* glsl */ `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNorm;
    in vec2 vUv;
    in vec4 vColor;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uZenithCol;
    uniform vec3 uHorizonCol;
    uniform vec3 uSunCol;
    uniform vec3 uAmbientCol;
    uniform float uNightFactor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform vec3 uPaintCol;
    uniform vec3 uAccentCol;
    uniform float uBrakeGlow;
    uniform float uEmissiveBoost;
    uniform float uUseTex;
    uniform sampler2D uTex;
    out vec4 outColor;
    ${COMMON_GLSL}
    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);
      float matId = vColor.a; // 0=paint, 1=glass, 2=matte/carbon, 3=emissive, 4=chrome/alloy, 5=prop/vertexColor, 6=taillight, 7=headlight, 8=brakeCaliper

      float sunVis = 1.0 - uNightFactor * 0.85;
      float NdotL = max(dot(N, L), 0.0);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      vec3 R = reflect(-V, N);
      vec3 envRefl = computeSkyColor(normalize(vec3(R.x, max(R.y, 0.01), R.z)), uSunDir, uZenithCol, uHorizonCol, uSunCol, uNightFactor, uTime);
      // Warm desert ground bounce reflection for lower angles of bodywork
      float groundMix = smoothstep(0.08, -0.25, R.y);
      envRefl = mix(envRefl, mix(uHorizonCol * 0.38, vec3(0.18, 0.14, 0.11), 0.55), groundMix);

      vec3 col = vec3(0.0);

      if (matId < 0.5) {
        // 0: Clearcoat Metallic Hypercar Paint
        vec3 base = uPaintCol;
        float metallic = 0.62;
        float specSharp = pow(max(dot(N, H), 0.0), 92.0) * 1.65 * (0.45 + 0.55 * sunVis);
        float clearcoat = pow(max(dot(N, H), 0.0), 220.0) * 2.2 * (0.45 + 0.55 * sunVis);
        vec3 diff = base * (1.0 - metallic * 0.45) * (uAmbientCol * 1.0 + uSunCol * NdotL * 1.35 * sunVis);
        float rim = fresnel * 0.72 + 0.14;
        col = diff + mix(envRefl, envRefl * base * 1.5, 0.38) * rim + uSunCol * (specSharp + clearcoat);
        // Subtle metallic flake shimmer at edges
        float flake = noise2(vWorldPos.xz * 24.0 + vWorldPos.y * 16.0);
        col += base * uSunCol * flake * 0.08 * NdotL * sunVis;
      } else if (matId < 1.5) {
        // 1: Tinted Glass Cockpit Canopy (ultra glossy Fresnel)
        vec3 base = vec3(0.025, 0.032, 0.045);
        float spec = pow(max(dot(N, H), 0.0), 240.0) * 2.8 * (0.5 + 0.5 * sunVis);
        col = mix(base, envRefl * 1.15, clamp(0.28 + fresnel * 0.72, 0.0, 0.96)) + uSunCol * spec;
      } else if (matId < 2.5) {
        // 2: Matte Carbon Fiber / Rubber Tires / Trim
        vec3 base = vColor.rgb;
        float weave = 0.92 + 0.08 * step(0.5, fract((vWorldPos.x + vWorldPos.y + vWorldPos.z) * 18.0));
        base *= weave;
        float spec = pow(max(dot(N, H), 0.0), 26.0) * 0.25 * sunVis;
        col = base * (uAmbientCol * 0.95 + uSunCol * NdotL * 1.05 * sunVis) + envRefl * fresnel * 0.16 + uSunCol * spec;
      } else if (matId < 3.5) {
        // 3: Custom Emissive Accent (nitro accents, gantry LEDs, checkpoint bars)
        col = vColor.rgb * (1.8 + uEmissiveBoost * 2.5);
      } else if (matId < 4.5) {
        // 4: Brushed Alloy / Chrome Rims & Exhaust Tips
        vec3 base = vColor.rgb;
        float spec = pow(max(dot(N, H), 0.0), 160.0) * 2.4 * (0.5 + 0.5 * sunVis);
        col = base * (uAmbientCol * 0.55 + uSunCol * NdotL * 0.9 * sunVis) + envRefl * (0.48 + 0.48 * fresnel) + uSunCol * spec;
      } else if (matId < 5.5) {
        // 5: Textured/Vertex-colored Environment Props (Signs, Palms, Rocks, Guardrails)
        vec3 base = vColor.rgb;
        if (uUseTex > 0.5) {
          vec4 tx = texture(uTex, vUv);
          base = pow(tx.rgb, vec3(2.2));
        }
        float wrap = max((dot(N, L) + 0.25) / 1.25, 0.0);
        col = base * (uAmbientCol * 1.0 + uSunCol * wrap * 1.25 * sunVis);
        if (uUseTex > 0.5 && uNightFactor > 0.2) {
          // Retro-reflective highway gantry signs gleam softly in night headlights!
          col += base * (0.42 * uNightFactor);
        }
      } else if (matId < 6.5) {
        // 6: Full-width LED Taillight / Brake Bar
        float boost = mix(1.6, 5.2, clamp(uBrakeGlow, 0.0, 1.0));
        col = vec3(1.0, 0.06, 0.03) * boost;
      } else if (matId < 7.5) {
        // 7: Crisp LED DRL Headlights
        col = mix(vec3(0.92, 0.96, 1.0), uAccentCol, 0.22) * (2.6 + 1.8 * uNightFactor);
      } else {
        // 8: Racing Brake Caliper / Rotor (glows red-orange under hard braking!)
        col = mix(uAccentCol * 0.85, vec3(1.0, 0.28, 0.04) * 3.8, clamp(uBrakeGlow, 0.0, 1.0));
      }

      // Soft aerial perspective fog (skip extreme emissives slightly so headlights pierce fog!)
      float camDist = length(uCamPos - vWorldPos);
      float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity, 1.35));
      float fogScale = (matId > 5.5 && matId < 7.5) ? 0.42 : (matId > 2.5 && matId < 3.5) ? 0.50 : 1.0;
      vec3 fogDir = normalize(vWorldPos - uCamPos);
      float sunDot = max(dot(fogDir, uSunDir), 0.0);
      vec3 fogCol = mix(uHorizonCol, uSunCol * 1.15, pow(sunDot, 4.0) * (0.58 - 0.45 * uNightFactor));
      col = mix(col, fogCol, clamp(fogAmt * fogScale, 0.0, 1.0));

      outColor = vec4(applyFinish(col, gl_FragCoord.xy), 1.0);
    }
  `;

  /* ---------------- 5. TEXTURED TRANSPARENT SPRITES / SHADOWS / BEAMS ---------------- */
  const SPRITE_VS = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec2 aUv;
    layout(location = 2) in vec4 aCol;
    uniform mat4 uViewProj;
    out vec2 vUv;
    out vec4 vCol;
    void main() {
      vUv = aUv;
      vCol = aCol;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `;

  const SPRITE_FS = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUv;
    in vec4 vCol;
    uniform sampler2D uTex;
    out vec4 outColor;
    void main() {
      vec4 t = texture(uTex, vUv);
      vec4 c = t * vCol;
      if (c.a < 0.01) discard;
      outColor = c;
    }
  `;

  global.MShaders = {
    SKY_VS, SKY_FS,
    ROAD_VS, ROAD_FS,
    TERRAIN_VS, TERRAIN_FS,
    PBR_VS, PBR_FS,
    SPRITE_VS, SPRITE_FS,
  };
})(window);
