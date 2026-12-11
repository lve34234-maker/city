import * as THREE from 'three';
import { WeatherState } from '../types/city';

const MAX_RAIN = 1600;
const MAX_SPLASH = 96;
const MAX_SNOW = 1500;
const MIST_COUNT = 22;

const _dummy = new THREE.Object3D();
const _velDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function createSoftCircleTexture(size = 64, softEdge = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  if (softEdge) {
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.35, 'rgba(241, 245, 249, 0.62)');
    grad.addColorStop(0.75, 'rgba(226, 232, 240, 0.16)');
    grad.addColorStop(1.0, 'rgba(226, 232, 240, 0.0)');
  } else {
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
    grad.addColorStop(0.45, 'rgba(226, 232, 240, 0.22)');
    grad.addColorStop(1.0, 'rgba(203, 213, 225, 0.0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface WeatherLightningEvent {
  pos: THREE.Vector3;
  intensity: number;
}

export class CityWeatherSystem {
  public readonly group = new THREE.Group();

  private weather: WeatherState = {
    condition: 'clear',
    intensity: 0.7,
    fogDensity: 0.12,
    windSpeed: 0.35,
  };

  // Rain streaks
  private rainMesh: THREE.InstancedMesh;
  private rainMat: THREE.MeshBasicMaterial;
  private rainPos = new Float32Array(MAX_RAIN * 3);
  private rainSpeed = new Float32Array(MAX_RAIN);

  // Rain splashes
  private splashMesh: THREE.InstancedMesh;
  private splashMat: THREE.MeshBasicMaterial;
  private splashPos = new Float32Array(MAX_SPLASH * 2);
  private splashAge = new Float32Array(MAX_SPLASH);
  private splashCursor = 0;

  // Snow particles
  private snowTex: THREE.CanvasTexture;
  private snowGeo: THREE.BufferGeometry;
  private snowMat: THREE.PointsMaterial;
  private snowPoints: THREE.Points;
  private snowPos = new Float32Array(MAX_SNOW * 3);
  private snowPhase = new Float32Array(MAX_SNOW);
  private snowSpeed = new Float32Array(MAX_SNOW);

  // Drifting volumetric mist layers
  private mistTex: THREE.CanvasTexture;
  private mistMat: THREE.MeshBasicMaterial;
  private mistGeo: THREE.PlaneGeometry;
  private mistMeshes: THREE.Mesh[] = [];
  private mistVel = new Float32Array(MIST_COUNT * 2);

  // Storm lightning bolt visual
  private boltGeo: THREE.BufferGeometry;
  private boltMat: THREE.LineBasicMaterial;
  private boltLine: THREE.Line;
  private boltAge = 99;
  private nextLightningTimer = 3.5;
  private clock = 0;

  constructor() {
    this.group.name = 'cityWeatherSystem';

    // 1. Rain InstancedMesh
    const rainGeo = new THREE.BoxGeometry(0.04, 1.45, 0.04);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe4ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, this.rainMat, MAX_RAIN);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.group.add(this.rainMesh);

    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainPos[i * 3] = (Math.random() - 0.5) * 140;
      this.rainPos[i * 3 + 1] = Math.random() * 64;
      this.rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
      this.rainSpeed[i] = 44 + Math.random() * 20;
    }

    // 2. Rain Splashes
    const splashGeo = new THREE.RingGeometry(0.18, 0.3, 12);
    splashGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, this.splashMat, MAX_SPLASH);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.group.add(this.splashMesh);
    for (let i = 0; i < MAX_SPLASH; i++) {
      this.splashAge[i] = 99;
    }

    // 3. Snow Points
    this.snowTex = createSoftCircleTexture(64, true);
    this.snowGeo = new THREE.BufferGeometry();
    for (let i = 0; i < MAX_SNOW; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 140;
      this.snowPos[i * 3 + 1] = Math.random() * 58;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
      this.snowPhase[i] = Math.random() * Math.PI * 2;
      this.snowSpeed[i] = 3.2 + Math.random() * 2.8;
    }
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowMat = new THREE.PointsMaterial({
      map: this.snowTex,
      color: 0xf8fafc,
      size: 0.68,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);

    // 4. Drifting Volumetric Mist Planes
    this.mistTex = createSoftCircleTexture(128, false);
    this.mistGeo = new THREE.PlaneGeometry(54, 54);
    this.mistGeo.rotateX(-Math.PI / 2);
    this.mistMat = new THREE.MeshBasicMaterial({
      map: this.mistTex,
      color: 0xdbe5ef,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < MIST_COUNT; i++) {
      const m = new THREE.Mesh(this.mistGeo, this.mistMat);
      m.position.set(
        (Math.random() - 0.5) * 190,
        2.5 + (i % 5) * 3.8 + Math.random() * 1.8,
        (Math.random() - 0.5) * 190
      );
      m.scale.setScalar(0.85 + Math.random() * 0.75);
      m.frustumCulled = false;
      this.mistVel[i * 2] = 0.6 + Math.random() * 0.8;
      this.mistVel[i * 2 + 1] = (Math.random() - 0.5) * 0.45;
      this.mistMeshes.push(m);
      this.group.add(m);
    }

    // 5. Storm Lightning Sky Bolt
    const boltPositions = new Float32Array(12 * 3);
    this.boltGeo = new THREE.BufferGeometry();
    this.boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
    });
    this.boltLine = new THREE.Line(this.boltGeo, this.boltMat);
    this.boltLine.frustumCulled = false;
    this.boltLine.visible = false;
    this.group.add(this.boltLine);
  }

  public setWeather(next: WeatherState) {
    const prevCondition = this.weather.condition;
    this.weather = {
      condition: next.condition,
      intensity: Math.max(0.2, Math.min(1, next.intensity)),
      fogDensity: Math.max(0, Math.min(1, next.fogDensity)),
      windSpeed: Math.max(0, Math.min(1, next.windSpeed)),
    };
    if (next.condition === 'storm' && prevCondition !== 'storm') {
      this.nextLightningTimer = 0.65;
    }
  }

  public getWeather(): WeatherState {
    return { ...this.weather };
  }

  public update(
    dt: number,
    focusCenter: THREE.Vector3,
    isNight: boolean,
    visible: boolean
  ): WeatherLightningEvent | null {
    this.group.visible = visible;
    if (!visible) return null;

    this.clock += dt;
    const { condition, intensity, fogDensity, windSpeed } = this.weather;
    const isRain = condition === 'rain' || condition === 'storm';
    const isSnow = condition === 'snow';
    const windX = 1.5 + windSpeed * (condition === 'storm' ? 18 : 11);
    const windZ = (windSpeed - 0.25) * 4.5;

    // 1. Update Rain Streaks + Ground Splashes
    this.rainMesh.visible = isRain;
    this.splashMesh.visible = isRain;
    if (isRain) {
      const activeCount = Math.max(
        180,
        Math.min(MAX_RAIN, Math.round(MAX_RAIN * (condition === 'storm' ? 0.55 + intensity * 0.45 : 0.3 + intensity * 0.5)))
      );
      this.rainMesh.count = activeCount;
      this.rainMat.opacity = isNight ? 0.42 : 0.52;
      this.rainMat.color.setHex(condition === 'storm' ? 0xbae6fd : 0xdbeafe);

      const speedMul = (condition === 'storm' ? 1.25 : 0.95) * (0.75 + intensity * 0.45);
      _velDir.set(windX, -48 * speedMul, windZ).normalize();
      _quat.setFromUnitVectors(_upAxis, _velDir);
      const streakLen = condition === 'storm' ? 1.45 : 1.05;

      const minX = focusCenter.x - 68;
      const maxX = focusCenter.x + 68;
      const minZ = focusCenter.z - 68;
      const maxZ = focusCenter.z + 68;
      const span = 136;

      for (let i = 0; i < activeCount; i++) {
        const idx = i * 3;
        let x = this.rainPos[idx] + windX * dt;
        let y = this.rainPos[idx + 1] - this.rainSpeed[i] * speedMul * dt;
        let z = this.rainPos[idx + 2] + windZ * dt;

        if (y < 0.08) {
          if (Math.random() < 0.08 * intensity) {
            const sIdx = this.splashCursor;
            this.splashCursor = (this.splashCursor + 1) % MAX_SPLASH;
            this.splashPos[sIdx * 2] = x;
            this.splashPos[sIdx * 2 + 1] = z;
            this.splashAge[sIdx] = 0;
          }
          y += 62;
          x = focusCenter.x + (Math.random() - 0.5) * span;
          z = focusCenter.z + (Math.random() - 0.5) * span;
        }
        if (x < minX) x += span;
        else if (x > maxX) x -= span;
        if (z < minZ) z += span;
        else if (z > maxZ) z -= span;

        this.rainPos[idx] = x;
        this.rainPos[idx + 1] = y;
        this.rainPos[idx + 2] = z;

        _dummy.position.set(x, y, z);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.set(1, streakLen, 1);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;

      // Update splashes
      let splashUpdated = false;
      for (let i = 0; i < MAX_SPLASH; i++) {
        if (this.splashAge[i] < 0.24) {
          this.splashAge[i] += dt;
          const t = this.splashAge[i] / 0.24;
          const sc = 0.6 + t * 2.2;
          _dummy.position.set(this.splashPos[i * 2], 0.12, this.splashPos[i * 2 + 1]);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(sc, 1, sc);
          _dummy.updateMatrix();
          this.splashMesh.setMatrixAt(i, _dummy.matrix);
          splashUpdated = true;
        } else if (this.splashAge[i] < 10) {
          this.splashAge[i] = 99;
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.splashMesh.setMatrixAt(i, _dummy.matrix);
          splashUpdated = true;
        }
      }
      if (splashUpdated) {
        this.splashMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 2. Update Snowflakes
    this.snowPoints.visible = isSnow;
    if (isSnow) {
      const activeSnow = Math.max(250, Math.min(MAX_SNOW, Math.round(MAX_SNOW * (0.25 + intensity * 0.75))));
      this.snowGeo.setDrawRange(0, activeSnow);
      this.snowMat.opacity = isNight ? 0.82 : 0.92;
      this.snowMat.size = 0.56 + intensity * 0.26;

      const span = 136;
      const minX = focusCenter.x - 68;
      const maxX = focusCenter.x + 68;
      const minZ = focusCenter.z - 68;
      const maxZ = focusCenter.z + 68;

      for (let i = 0; i < activeSnow; i++) {
        const idx = i * 3;
        const ph = this.snowPhase[i];
        const flutterX = Math.sin(this.clock * 1.45 + ph) * 2.1;
        const flutterZ = Math.cos(this.clock * 1.15 + ph * 1.3) * 1.9;
        let x = this.snowPos[idx] + (windX * 0.55 + flutterX) * dt;
        let y = this.snowPos[idx + 1] - this.snowSpeed[i] * (0.65 + intensity * 0.55) * dt;
        let z = this.snowPos[idx + 2] + (windZ * 0.55 + flutterZ) * dt;

        if (y < 0.1) {
          y += 58;
          x = focusCenter.x + (Math.random() - 0.5) * span;
          z = focusCenter.z + (Math.random() - 0.5) * span;
        }
        if (x < minX) x += span;
        else if (x > maxX) x -= span;
        if (z < minZ) z += span;
        else if (z > maxZ) z -= span;

        this.snowPos[idx] = x;
        this.snowPos[idx + 1] = y;
        this.snowPos[idx + 2] = z;
      }
      (this.snowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Update Low Drifting Volumetric Mist
    const effectiveMist =
      condition === 'fog'
        ? Math.max(0.45, fogDensity * 0.9 + intensity * 0.35)
        : fogDensity > 0.22
          ? (fogDensity - 0.22) * 0.72
          : condition === 'storm'
            ? 0.24
            : 0;

    if (effectiveMist > 0.02) {
      this.mistMat.opacity = Math.min(0.36, effectiveMist * (isNight ? 0.28 : 0.34));
      this.mistMat.color.setHex(
        isNight
          ? condition === 'storm'
            ? 0x1e293b
            : 0x334155
          : condition === 'storm'
            ? 0x64748b
            : 0xdbe6f0
      );
      const mistScaleMul = 0.9 + effectiveMist * 0.5;
      for (let i = 0; i < MIST_COUNT; i++) {
        const m = this.mistMeshes[i];
        m.visible = true;
        m.position.x += (this.mistVel[i * 2] * (0.6 + windSpeed * 3.8)) * dt;
        m.position.z += (this.mistVel[i * 2 + 1] + windZ * 0.18) * dt;
        if (m.position.x > focusCenter.x + 115) m.position.x -= 230;
        if (m.position.x < focusCenter.x - 115) m.position.x += 230;
        if (m.position.z > focusCenter.z + 115) m.position.z -= 230;
        if (m.position.z < focusCenter.z - 115) m.position.z += 230;
        m.scale.setScalar(mistScaleMul * (0.85 + (i % 4) * 0.22));
      }
    } else {
      for (let i = 0; i < MIST_COUNT; i++) {
        this.mistMeshes[i].visible = false;
      }
    }

    // 4. Storm Lightning Flash & Bolt
    let lightningEvent: WeatherLightningEvent | null = null;
    if (this.boltAge < 0.22) {
      this.boltAge += dt;
      const flicker = this.boltAge < 0.07 ? 1.0 : this.boltAge < 0.12 ? 0.3 : 0.85 * (1 - this.boltAge / 0.22);
      this.boltMat.opacity = Math.max(0, flicker);
      this.boltLine.visible = this.boltMat.opacity > 0.02;
    } else {
      this.boltLine.visible = false;
    }

    if (condition === 'storm') {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.nextLightningTimer = (3.2 + Math.random() * 5.2) / (0.65 + intensity * 0.55);
        const bx = focusCenter.x + (Math.random() - 0.5) * 110;
        const bz = focusCenter.z + (Math.random() - 0.5) * 110;
        const arr = (this.boltGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
        let cx = bx;
        let cy = 88;
        let cz = bz;
        for (let k = 0; k < 12; k++) {
          arr[k * 3] = cx;
          arr[k * 3 + 1] = cy;
          arr[k * 3 + 2] = cz;
          cx += (Math.random() - 0.5) * 7.5;
          cy -= 7.8;
          cz += (Math.random() - 0.5) * 7.5;
        }
        (this.boltGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        this.boltAge = 0;
        this.boltLine.visible = true;
        this.boltMat.opacity = 1;
        lightningEvent = {
          pos: new THREE.Vector3(bx, 34, bz),
          intensity: 0.55 + intensity * 0.45,
        };
      }
    }

    return lightningEvent;
  }

  public dispose() {
    this.rainMesh.geometry.dispose();
    this.rainMat.dispose();
    this.splashMesh.geometry.dispose();
    this.splashMat.dispose();
    this.snowTex.dispose();
    this.snowGeo.dispose();
    this.snowMat.dispose();
    this.mistTex.dispose();
    this.mistGeo.dispose();
    this.mistMat.dispose();
    this.boltGeo.dispose();
    this.boltMat.dispose();
  }
}
