import * as THREE from 'three';

/**
 * Full-screen post-processing pass placed between UnrealBloomPass and OutputPass.
 * Provides radial shockwave chromatic aberration, thermal blast flash, scope vignette,
 * and subtle Backrooms proximity dread distortion without breaking ACESFilmic output.
 */
export const CinematicImpactShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAberration: { value: 0 },
    uImpactPulse: { value: 0 },
    uFlashColor: { value: new THREE.Color('#fff7ed') },
    uFlashStrength: { value: 0 },
    uVignette: { value: 0.1 },
    uFearPulse: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uImpactPulse;
    uniform vec3 uFlashColor;
    uniform float uFlashStrength;
    uniform float uVignette;
    uniform float uFearPulse;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

      // Subtle radial pressure-wave UV warp during heavy detonations
      float wave = sin(dist * 26.0 - uTime * 18.0) * exp(-dist * 3.2);
      vec2 uv = vUv - dir * wave * uImpactPulse * 0.012;

      // Chromatic aberration toward frame edges on impact / horror / scope zoom
      float ca = (uAberration * 0.014 + uFearPulse * 0.0055) * (0.3 + dist * 1.45);
      vec2 rUv = clamp(uv + dir * ca, 0.0, 1.0);
      vec2 gUv = clamp(uv, 0.0, 1.0);
      vec2 bUv = clamp(uv - dir * ca, 0.0, 1.0);

      vec4 colG = texture2D(tDiffuse, gUv);
      vec3 col = vec3(
        texture2D(tDiffuse, rUv).r,
        colG.g,
        texture2D(tDiffuse, bUv).b
      );

      // Thermal blast over-exposure flash (preserves HDR balance cleanly)
      if (uFlashStrength > 0.001) {
        col = mix(col, col + uFlashColor * 1.15, clamp(uFlashStrength, 0.0, 0.65));
      }

      // Horror analog grain & slight eerie desaturation in Backrooms proximity
      if (uFearPulse > 0.001) {
        float grain = (hash12(vUv * vec2(640.0, 360.0) + uTime * 47.0) - 0.5) * 0.085 * uFearPulse;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(lum), uFearPulse * 0.34);
        col += vec3(grain);
      }

      // Smooth edge vignette
      float vig = smoothstep(0.38, 0.96, dist);
      col *= 1.0 - vig * clamp(uVignette, 0.0, 0.85);

      gl_FragColor = vec4(max(col, vec3(0.0)), colG.a);
    }
  `,
};

/**
 * GPU-friendly volumetric billboard shader for fire, billowing smoke, frost & toxic mist.
 * Zero boxy geometry edges; renders smooth FBM-like cloud puffs with blackbody heat cores.
 */
export function createVolumetricParticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uViewportScale: { value: 600 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aLife;
      attribute float aKind;
      attribute float aSeed;

      uniform float uViewportScale;

      varying vec3 vColor;
      varying float vLife;
      varying float vKind;
      varying float vSeed;

      void main() {
        vColor = aColor;
        vLife = aLife;
        vKind = aKind;
        vSeed = aSeed;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(0.35, -mvPosition.z);
        gl_PointSize = clamp((aSize * uViewportScale) / dist, 1.0, 260.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;

      varying vec3 vColor;
      varying float vLife;
      varying float vKind;
      varying float vSeed;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.55;
        for (int i = 0; i < 3; i++) {
          v += amp * valueNoise(p);
          p *= 2.08;
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        if (vLife <= 0.0 || vLife >= 1.0) discard;

        vec2 uv = gl_PointCoord - 0.5;
        float ang = vSeed * 6.28318 + vLife * 1.4;
        float c = cos(ang);
        float s = sin(ang);
        vec2 rotUv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);

        float r = length(uv) * 2.0;
        if (r > 1.0) discard;

        float n = fbm(rotUv * 3.8 + vec2(vSeed * 19.3, uTime * 0.45));
        float radial = 1.0 - smoothstep(0.12, 0.98, r + (n - 0.5) * 0.42);
        if (radial <= 0.01) discard;

        vec3 col = vColor;
        float alpha = radial;

        if (vKind < 0.5) {
          // Kind 0: Fire & plasma -> white-hot blackbody center cooling to smoke/ash
          float heat = (1.0 - smoothstep(0.0, 0.52, vLife)) * (1.0 - smoothstep(0.0, 0.72, r));
          vec3 coreHot = mix(vColor * 1.55, vec3(1.5, 1.25, 0.85), heat);
          vec3 ashTint = mix(vColor * 0.45, vec3(0.14, 0.15, 0.18), smoothstep(0.38, 0.9, vLife));
          col = mix(coreHot, ashTint, smoothstep(0.28, 0.88, vLife));
          float fade = smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
          alpha = radial * fade * 0.88;
        } else if (vKind < 1.5) {
          // Kind 1: Billowing smoke / concrete dust
          float puffShade = 0.78 + n * 0.42;
          col = vColor * puffShade;
          float fade = smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.42, 1.0, vLife));
          alpha = radial * fade * 0.58;
        } else {
          // Kind 2: Frost / Acid / Arcane Energy mist
          float shimmer = 0.85 + 0.45 * n;
          vec3 brightCore = mix(vColor, vec3(1.15), (1.0 - r) * 0.45 * (1.0 - vLife));
          col = brightCore * shimmer * 1.35;
          float fade = smoothstep(0.0, 0.1, vLife) * (1.0 - smoothstep(0.4, 1.0, vLife));
          alpha = radial * fade * 0.75;
        }

        if (alpha <= 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

/**
 * Turbulent supersonic shockwave ring shader (Mach wavefront + trailing turbulence).
 */
export function createShockwaveShaderMaterial(colorHex: string, isDustRing = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uIsDust: { value: isDustRing ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uTime;
      uniform float uIsDust;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float turb = noise(vec2(ang * 4.5 + uTime * 2.0, r * 10.0 - uTime * 6.0));
        float wavePos = mix(0.28, 0.88, 1.0 - pow(1.0 - uProgress, 2.2));
        float width = mix(0.24, 0.09, uProgress);

        float distToWave = abs(r - wavePos + (turb - 0.5) * 0.07);
        float ring = exp(-pow(distToWave / max(0.025, width), 2.0));
        float innerGlow = smoothstep(wavePos, 0.0, r) * 0.14 * (1.0 - uProgress);

        float fade = pow(1.0 - uProgress, uIsDust > 0.5 ? 1.25 : 1.55);
        float alpha = clamp((ring + innerGlow) * fade, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 col = mix(uColor, vec3(1.4, 1.35, 1.25), ring * (1.0 - uProgress * 0.7) * (uIsDust > 0.5 ? 0.25 : 0.75));
        gl_FragColor = vec4(col, alpha * (uIsDust > 0.5 ? 0.65 : 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: isDustRing ? THREE.NormalBlending : THREE.AdditiveBlending,
    toneMapped: isDustRing,
  });
}

/**
 * Volumetric animated 3D plasma/fireball core shader for explosion flashes.
 */
export function createFireballShaderMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uProgress: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      uniform float uTime;
      uniform float uProgress;

      void main() {
        vLocalPos = position;
        float disp = sin(position.x * 6.0 + uTime * 14.0) *
                     cos(position.y * 6.0 - uTime * 11.0) *
                     sin(position.z * 6.0 + uTime * 9.0);
        vec3 displaced = position + normal * disp * (0.14 + uProgress * 0.16);
        vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float ndotv = clamp(abs(dot(normalize(vNormal), viewDir)), 0.0, 1.0);
        float turb = sin(vLocalPos.x * 9.0 + uTime * 12.0) *
                     sin(vLocalPos.y * 9.0 - uTime * 10.0) *
                     cos(vLocalPos.z * 9.0 + uTime * 8.0);

        float coreHot = pow(ndotv, 1.35) * (1.0 - uProgress * 0.65);
        vec3 hotWhite = vec3(1.65, 1.48, 1.2);
        vec3 ember = uColor * 1.45;
        vec3 col = mix(ember, hotWhite, clamp(coreHot + turb * 0.25, 0.0, 1.0));

        float rimFade = smoothstep(0.0, 0.55, ndotv);
        float alpha = rimFade * pow(1.0 - uProgress, 1.45) * 0.92;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Scrolling helical energy sheath shader for Orbital Cannon, Railgun, Laser & Solar Flare beams.
 */
export function createEnergyBeamShaderMaterial(
  colorHex: string,
  scrollSpeed = 8.0,
  bandFreq = 18.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
      uScrollSpeed: { value: scrollSpeed },
      uBandFreq: { value: bandFreq },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uScrollSpeed;
      uniform float uBandFreq;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        float ndotv = abs(dot(normalize(vNormal), normalize(vViewPos)));
        float coreMask = pow(ndotv, 1.15);

        float helix1 = 0.5 + 0.5 * sin(vUv.y * uBandFreq - uTime * uScrollSpeed + vUv.x * 12.566);
        float helix2 = 0.5 + 0.5 * cos(vUv.y * (uBandFreq * 0.65) - uTime * (uScrollSpeed * 1.4) - vUv.x * 6.283);
        float bands = mix(0.55, 1.45, helix1 * 0.65 + helix2 * 0.35);

        vec3 col = mix(uColor * 1.3, vec3(1.5, 1.5, 1.5), pow(ndotv, 2.6) * 0.72) * bands;
        float edgeAlpha = smoothstep(0.04, 0.45, coreMask);
        gl_FragColor = vec4(col, edgeAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Swirling relativistic accretion disk shader for Black Hole.
 */
export function createBlackHoleDiskShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r < 0.28 || r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float spiral1 = 0.5 + 0.5 * sin(ang * 5.0 + 14.0 * log(r) - uTime * 9.0);
        float spiral2 = 0.5 + 0.5 * cos(ang * 9.0 - 22.0 * r - uTime * 13.0);

        float innerPhoton = exp(-pow((r - 0.35) / 0.065, 2.0));
        float outerFade = smoothstep(0.28, 0.38, r) * (1.0 - smoothstep(0.56, 1.0, r));

        vec3 violet = vec3(0.56, 0.24, 0.98);
        vec3 cyan = vec3(0.32, 0.82, 1.1);
        vec3 hot = vec3(1.65, 1.4, 1.8);

        vec3 col = mix(violet, cyan, spiral2 * 0.55) * (0.6 + spiral1 * 0.9);
        col = mix(col, hot, clamp(innerPhoton * 0.95, 0.0, 1.0));

        float alpha = clamp((outerFade * (0.45 + 0.55 * spiral1) + innerPhoton * 0.75) * uOpacity, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Swirling translucent atmospheric vortex funnel shader for Tornado.
 */
export function createTornadoFunnelShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      uniform float uTime;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uv.y * 5.0 - uTime * 4.5) * (0.35 + uv.y * 0.95);
        float swayZ = cos(uv.y * 4.2 - uTime * 3.8) * (0.35 + uv.y * 0.95);
        pos.x += sway;
        pos.z += swayZ;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        float ndotv = abs(dot(normalize(vNormal), normalize(vViewPos)));
        float swirl1 = 0.5 + 0.5 * sin(vUv.x * 25.132 + vUv.y * 16.0 - uTime * 11.0);
        float swirl2 = 0.5 + 0.5 * cos(vUv.x * 12.566 - vUv.y * 10.0 - uTime * 7.5);

        vec3 dustCol = vec3(0.46, 0.54, 0.62);
        vec3 windGlow = vec3(0.36, 0.92, 0.84);
        vec3 col = mix(dustCol, windGlow, swirl2 * 0.42 + (1.0 - ndotv) * 0.35);

        float vertFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
        float rim = mix(0.45, 1.0, 1.0 - pow(ndotv, 1.3));
        float alpha = vertFade * rim * (0.35 + swirl1 * 0.55) * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
