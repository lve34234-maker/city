import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CameraPreset,
  CityDestructionStats,
  CreatureId,
  EternatusForm,
  InteractionMode,
  KoreaCitySpec,
  WeaponId,
  WeaponSpec,
} from '../types/city';
import { WEAPON_MAP, WEAPONS } from '../data/weapons';
import { createCityMaterialLibrary, CityMaterialLibrary } from './materials';
import { buildCityScene, BuiltCityResult } from './cityBuilder';
import { buildRealCityScene } from './realCityBuilder';
import { loadRealWorldCityGeo, RealWorldGeoData } from './realWorldLoader';
import { soundEngine } from './sound';
import { DestructibleBuilding, DestructibleSegment } from './types';
import { CityCreatureManager } from './creatures';
import { updateVehicleVisuals } from './vehicles';

// Reusable scratch math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface DebrisItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: THREE.Vector3;
  color: number;
  life: number;
  maxLife: number;
}

interface ParticleItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  growRate: number;
  color: number;
  life: number;
  maxLife: number;
}

interface ProjectileEntity {
  kind: 'missile' | 'meteor' | 'nuke_bomb' | 'carpet' | 'lava' | 'submunition';
  mesh: THREE.Group;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  vel: THREE.Vector3;
  gravity?: number;
  weapon: WeaponId;
  trailTimer: number;
}

interface ShockwaveEntity {
  mesh: THREE.Mesh;
  maxRadius: number;
  age: number;
  duration: number;
  color: number;
}

interface FlashCoreEntity {
  mesh: THREE.Mesh;
  maxScale: number;
  age: number;
  duration: number;
}

interface MushroomCloudEntity {
  group: THREE.Group;
  stem: THREE.Mesh;
  cap: THREE.Mesh;
  ring: THREE.Mesh;
  wilson: THREE.Mesh;
  age: number;
  duration: number;
}

interface EarthquakeWaveEntity {
  origin: THREE.Vector3;
  age: number;
  duration: number;
  maxRadius: number;
  damagedBuildings: Set<string>;
  ringMesh: THREE.Mesh;
}

interface TornadoEntity {
  group: THREE.Group;
  rings: THREE.Mesh[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  duration: number;
  damageTimer: number;
}

interface BlackHoleEntity {
  group: THREE.Group;
  ring: THREE.Mesh;
  pos: THREE.Vector3;
  radius: number;
  age: number;
  duration: number;
  detonated: boolean;
}

interface AntiGravityEntity {
  origin: THREE.Vector3;
  ring: THREE.Mesh;
  radius: number;
  age: number;
  duration: number;
  slammed: boolean;
}

interface TransientFxEntity {
  obj: THREE.Object3D;
  age: number;
  duration: number;
  kind: 'beam' | 'bolt' | 'dome' | 'pillar';
}

interface DelayedStrikeEntity {
  delay: number;
  pos: THREE.Vector3;
  weapon: WeaponId;
  radius: number;
  damage: number;
  impulse: number;
  color: string;
}

export interface EngineCallbacks {
  onStatsChange: (stats: CityDestructionStats) => void;
  onLandmarkDestroyed: (landmarkName: string) => void;
  onWebGLContextError?: (msg: string) => void;
  onRealWorldStatus?: (status: { loading: boolean; message: string | null }) => void;
}

export class CityDestructionEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock = new THREE.Clock();

  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private flashLight!: THREE.PointLight;

  private matLib: CityMaterialLibrary | null = null;
  private builtCity: BuiltCityResult | null = null;
  private creatureManager: CityCreatureManager | null = null;
  private summonedCreatures: Record<CreatureId, boolean> = {
    godzilla: false,
    dialga: false,
    pikachu: false,
    eternatus: false,
  };
  private eternatusForm: EternatusForm = 'normal';
  private currentCity: KoreaCitySpec | null = null;
  private currentRealGeo: RealWorldGeoData | null = null;
  private loadAbortController: AbortController | null = null;
  private loadSeq = 0;
  private isNight = false;

  private interactionMode: InteractionMode = 'attack';
  private activeWeapon: WeaponId = 'missile';
  private lastShotTime = 0;
  private shotsFired = 0;
  private lastFrameMs = 0;
  private smoothedFrameMs = 16.7;
  private isLowFpsProtected = false;
  private lowFpsProtectionUntil = 0;

  // Camera transition & shake
  private camPresetActive = false;
  private camTargetPos = new THREE.Vector3(56, 44, 64);
  private camTargetLook = new THREE.Vector3(0, 4, 0);
  private shakeIntensity = 0;

  // Aiming & laser drag
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = new THREE.Vector2();
  private isPointerDown = false;
  private isLaserFiring = false;
  private laserBeamGroup: THREE.Group;
  private laserShaft!: THREE.Group;
  private laserHotspot!: THREE.Mesh;
  private laserRing!: THREE.Mesh;
  private reticleMesh: THREE.Mesh;
  private hoverPoint = new THREE.Vector3();
  private hasHoverPoint = false;

  // Physics pools
  private readonly MAX_DEBRIS = 2200;
  private debrisPool: DebrisItem[] = [];
  private debrisInstanced!: THREE.InstancedMesh;
  private debrisCursor = 0;

  private readonly MAX_PARTICLES = 850;
  private particlePool: ParticleItem[] = [];
  private particleInstanced!: THREE.InstancedMesh;
  private particleCursor = 0;

  private readonly MAX_RUBBLE = 700;
  private rubbleInstanced!: THREE.InstancedMesh;
  private rubbleCursor = 0;

  // Active FX entities
  private projectiles: ProjectileEntity[] = [];
  private shockwaves: ShockwaveEntity[] = [];
  private flashCores: FlashCoreEntity[] = [];
  private mushroomClouds: MushroomCloudEntity[] = [];
  private earthquakes: EarthquakeWaveEntity[] = [];
  private tornadoes: TornadoEntity[] = [];
  private blackholes: BlackHoleEntity[] = [];
  private antigravities: AntiGravityEntity[] = [];
  private transientFx: TransientFxEntity[] = [];
  private delayedStrikes: DelayedStrikeEntity[] = [];
  private craters: THREE.Mesh[] = [];
  private fissures: THREE.Mesh[] = [];
  private fxGroup = new THREE.Group();

  private frameId = 0;
  private disposed = false;
  private statsDirty = false;
  private lastStatsEmit = 0;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7ca3c7');
    this.scene.fog = new THREE.FogExp2('#7ca3c7', 0.004);

    // Mandatory studio environment map via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 480);
    this.camera.position.set(56, 44, 64);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 195;
    this.controls.target.set(0, 4, 0);

    this.controls.addEventListener('start', () => {
      this.camPresetActive = false;
    });

    this.setupLighting();
    this.setupPools();

    // Reticle & Laser Beam visuals
    this.reticleMesh = this.createReticle();
    this.scene.add(this.reticleMesh);
    this.laserBeamGroup = this.createLaserBeam();
    this.laserBeamGroup.visible = false;
    this.laserRing.visible = false;
    this.scene.add(this.laserBeamGroup, this.laserRing);
    this.scene.add(this.fxGroup);

    // GPU Post-Processing Bloom pipeline (skipped on software GL to avoid latency)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.38,
        0.52,
        0.88
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.bindEvents();
    this.applyAtmosphere();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.tick();
  }

  private setupLighting() {
    this.keyLight = new THREE.DirectionalLight('#fff2dc', 2.2);
    this.keyLight.position.set(56, 82, 48);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 230;
    const d = 70;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00045;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.hemiLight = new THREE.HemisphereLight('#b5d8ff', '#3a342e', 0.95);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#7dd3fc', 0.78);
    this.rimLight.position.set(-60, 38, -54);
    this.scene.add(this.rimLight);

    this.flashLight = new THREE.PointLight('#ff9d42', 0, 125, 1.45);
    this.scene.add(this.flashLight);
  }

  private setupPools() {
    // 1. Dynamic flying debris chunks
    const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.25,
    });
    this.debrisInstanced = new THREE.InstancedMesh(debrisGeo, debrisMat, this.MAX_DEBRIS);
    this.debrisInstanced.frustumCulled = false;
    this.debrisInstanced.castShadow = !this.isSoftwareGl;
    this.debrisInstanced.receiveShadow = true;

    for (let i = 0; i < this.MAX_DEBRIS; i++) {
      this.debrisPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: new THREE.Vector3(0, 0, 0),
        color: 0x94a3b8,
        life: 0,
        maxLife: 1,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.debrisInstanced.setMatrixAt(i, _dummy.matrix);
      this.debrisInstanced.setColorAt(i, _color.setHex(0x94a3b8));
    }
    this.debrisInstanced.instanceMatrix.needsUpdate = true;
    if (this.debrisInstanced.instanceColor) this.debrisInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.debrisInstanced);

    // 2. Fire/smoke/spark particles
    const partGeo = new THREE.DodecahedronGeometry(1, 0);
    const partMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.05,
    });
    this.particleInstanced = new THREE.InstancedMesh(partGeo, partMat, this.MAX_PARTICLES);
    this.particleInstanced.frustumCulled = false;

    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 0,
        growRate: 1,
        color: 0xff6b35,
        life: 0,
        maxLife: 1,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(i, _dummy.matrix);
      this.particleInstanced.setColorAt(i, _color.setHex(0xff6b35));
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.particleInstanced);

    // 3. Persistent 3D Rubble mounds on collapsed sites
    const rubbleGeo = new THREE.DodecahedronGeometry(1, 0);
    const rubbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.12,
      flatShading: true,
    });
    this.rubbleInstanced = new THREE.InstancedMesh(rubbleGeo, rubbleMat, this.MAX_RUBBLE);
    this.rubbleInstanced.frustumCulled = false;
    this.rubbleInstanced.receiveShadow = true;
    for (let i = 0; i < this.MAX_RUBBLE; i++) {
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.rubbleInstanced.setMatrixAt(i, _dummy.matrix);
      this.rubbleInstanced.setColorAt(i, _color.setHex(0x475569));
    }
    this.rubbleInstanced.instanceMatrix.needsUpdate = true;
    if (this.rubbleInstanced.instanceColor) this.rubbleInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.rubbleInstanced);
  }

  private createReticle(): THREE.Mesh {
    const geo = new THREE.RingGeometry(1.8, 2.25, 36);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: '#f97316',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.14;
    mesh.visible = false;
    return mesh;
  }

  private createLaserBeam(): THREE.Group {
    const g = new THREE.Group();
    this.laserShaft = new THREE.Group();

    // Unit-length cylinders oriented along +Z from z=0 (below player eye-line) to z=1 (target)
    const coreGeo = new THREE.CylinderGeometry(0.16, 0.34, 1, 12);
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.5);
    const coreMat = new THREE.MeshBasicMaterial({ color: '#fff1f2' });
    const core = new THREE.Mesh(coreGeo, coreMat);

    const midGeo = new THREE.CylinderGeometry(0.42, 0.85, 1, 14);
    midGeo.rotateX(Math.PI / 2);
    midGeo.translate(0, 0, 0.5);
    const midMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mid = new THREE.Mesh(midGeo, midMat);

    const outerGeo = new THREE.CylinderGeometry(0.85, 1.45, 1, 14);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, 0.5);
    const outerMat = new THREE.MeshBasicMaterial({
      color: '#dc2626',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);

    this.laserShaft.add(core, mid, outer);

    this.laserHotspot = new THREE.Mesh(
      new THREE.SphereGeometry(1.45, 14, 14),
      new THREE.MeshBasicMaterial({ color: '#fecaca', transparent: true, opacity: 0.92 })
    );

    const ringGeo = new THREE.RingGeometry(1.3, 3.6, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#f87171',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.laserRing = new THREE.Mesh(ringGeo, ringMat);

    g.add(this.laserShaft, this.laserHotspot);
    return g;
  }

  private aimLaserAt(target: THREE.Vector3) {
    // Emit from slightly below the player's camera forward sightline toward target
    const camUp = _v1.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const camFwd = _v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const origin = _v3
      .copy(this.camera.position)
      .addScaledVector(camFwd, 4.8)
      .addScaledVector(camUp, -2.05);

    const dist = Math.max(0.6, origin.distanceTo(target));
    this.laserBeamGroup.position.copy(origin);
    this.laserBeamGroup.lookAt(target);

    const t = performance.now() * 0.032;
    const pulse = 0.88 + Math.sin(t) * 0.16;
    this.laserShaft.scale.set(pulse, pulse, dist);
    this.laserHotspot.position.set(0, 0, dist);
    this.laserHotspot.scale.setScalar(0.95 + Math.sin(t * 1.25) * 0.22);

    this.laserRing.position.set(target.x, Math.max(0.12, target.y + 0.12), target.z);
  }

  public async loadCity(city: KoreaCitySpec, resetCamera = true) {
    const mySeq = ++this.loadSeq;
    this.loadAbortController?.abort();
    const controller = new AbortController();
    this.loadAbortController = controller;

    const canReuseRealGeo =
      !resetCamera &&
      this.currentRealGeo &&
      Math.abs(this.currentRealGeo.centerLat - city.lat) < 0.0001 &&
      Math.abs(this.currentRealGeo.centerLng - city.lng) < 0.0001;

    let geoData: RealWorldGeoData | null = null;
    if (canReuseRealGeo) {
      geoData = this.currentRealGeo;
    } else {
      const label = city.districtName ? `${city.name} ${city.districtName}` : city.name;
      this.callbacks.onRealWorldStatus?.({
        loading: true,
        message: `${label} 실제 건물 · 도로 3D 지형 불러오는 중...`,
      });
      geoData = await loadRealWorldCityGeo(
        city.lat,
        city.lng,
        city.hanokRatio > 0.35,
        controller.signal
      );
      if (this.disposed || mySeq !== this.loadSeq) {
        return;
      }
    }

    this.clearCurrentCity();
    this.currentCity = city;
    this.shotsFired = 0;
    this.lastFrameMs = 0;
    this.smoothedFrameMs = this.isSoftwareGl ? 95 : 16.7;
    this.isLowFpsProtected = false;
    this.lowFpsProtectionUntil = 0;
    this.matLib = createCityMaterialLibrary(this.renderer, city.groundTint);

    if (geoData && (geoData.buildings.length > 0 || geoData.roads.length > 0 || geoData.waterPolygons.length > 0)) {
      this.currentRealGeo = geoData;
      this.builtCity = buildRealCityScene(city, geoData, this.matLib, this.isNight, this.isSoftwareGl);
      this.callbacks.onRealWorldStatus?.({
        loading: false,
        message:
          geoData.buildings.length > 0
            ? `실제 지도 건물·도로 3D 반영 완료`
            : `실제 도로·수계 반영 완료 (건물 미등록/해상 구역)`,
      });
    } else {
      this.currentRealGeo = null;
      this.builtCity = buildCityScene(city, this.matLib, this.isNight, this.isSoftwareGl);
      this.callbacks.onRealWorldStatus?.({
        loading: false,
        message: null,
      });
    }

    this.scene.add(this.builtCity.cityGroup);

    // Register Godzilla, Dialga, Pikachu, and Eternatus (initially unsummoned until player toggles summon)
    this.creatureManager = new CityCreatureManager(this.builtCity, this.isSoftwareGl);
    this.creatureManager.syncSummonedState(this.summonedCreatures, this.eternatusForm);
    this.scene.add(this.creatureManager.group);

    if (resetCamera) {
      this.setCameraPreset('aerial');
    }
    this.emitStats(true);
  }

  public summonEternatus(form: EternatusForm) {
    this.eternatusForm = form;
    this.summonedCreatures.eternatus = true;
    if (this.creatureManager) {
      this.creatureManager.setEternatusForm(form);
      this.creatureManager.setSummoned('eternatus', true);
      const pose = this.creatureManager.getCreaturePose('eternatus');
      this.spawnShockwave(
        new THREE.Vector3(pose.pos.x, 0.25, pose.pos.z),
        form === 'eternamax' ? 22 : 12,
        '#f43f7e',
        0.78
      );
      this.setCameraPreset('eternatus');
    }
  }

  public dismissEternatus() {
    this.summonedCreatures.eternatus = false;
    this.creatureManager?.setSummoned('eternatus', false);
  }

  public toggleCreatureSummon(id: CreatureId): boolean {
    const next = !this.summonedCreatures[id];
    this.summonedCreatures[id] = next;
    this.creatureManager?.setSummoned(id, next);

    if (next && this.creatureManager) {
      const pose = this.creatureManager.getCreaturePose(id);
      const waveColor =
        id === 'godzilla'
          ? '#38bdf8'
          : id === 'dialga'
            ? '#60a5fa'
            : id === 'eternatus'
              ? '#f43f7e'
              : '#facc15';
      this.spawnShockwave(
        new THREE.Vector3(pose.pos.x, 0.2, pose.pos.z),
        id === 'godzilla' ? 14 : id === 'eternatus' ? 16 : id === 'dialga' ? 10 : 6,
        waveColor,
        0.7
      );
      this.setCameraPreset(id);
    }
    return next;
  }

  public resetCity() {
    if (!this.currentCity) return;
    soundEngine.playResetChime();
    void this.loadCity(this.currentCity, false);
  }

  public setNightMode(night: boolean) {
    if (this.isNight === night) return;
    this.isNight = night;
    this.applyAtmosphere();
    if (this.currentCity) {
      void this.loadCity(this.currentCity, false);
    }
  }

  private applyAtmosphere() {
    const bgHex = this.isNight ? '#080e1a' : '#7ba2c7';
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, this.isNight ? 0.0036 : 0.0025);

    if (this.isNight) {
      this.keyLight.color.set('#b8d4ff');
      this.keyLight.intensity = 1.05;
      this.hemiLight.color.set('#274066');
      this.hemiLight.groundColor.set('#0f141e');
      this.hemiLight.intensity = 0.65;
      this.rimLight.color.set('#38bdf8');
      this.rimLight.intensity = 0.9;
      if (this.bloomPass) this.bloomPass.strength = 0.52;
    } else {
      this.keyLight.color.set('#fff2dc');
      this.keyLight.intensity = 2.2;
      this.hemiLight.color.set('#bce0ff');
      this.hemiLight.groundColor.set('#3f3932');
      this.hemiLight.intensity = 0.95;
      this.rimLight.color.set('#93c5fd');
      this.rimLight.intensity = 0.76;
      if (this.bloomPass) this.bloomPass.strength = 0.36;
    }
  }

  public setWeapon(weapon: WeaponId) {
    this.activeWeapon = weapon;
    const spec = WEAPON_MAP[weapon] ?? WEAPONS[0];
    if (spec) {
      (this.reticleMesh.material as THREE.MeshBasicMaterial).color.set(spec.accentHex);
      const scale = Math.max(0.65, spec.blastRadius / 11);
      this.reticleMesh.scale.setScalar(scale);
    }
    this.isLaserFiring = false;
    this.laserBeamGroup.visible = false;
    this.laserRing.visible = false;
    soundEngine.stopLaserBeamSound();
  }

  public setInteractionMode(mode: InteractionMode) {
    this.interactionMode = mode;
    this.controls.mouseButtons =
      mode === 'attack'
        ? {
            LEFT: null as unknown as THREE.MOUSE,
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.ROTATE,
          }
        : {
            LEFT: THREE.MOUSE.ROTATE,
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.PAN,
          };

    this.controls.touches =
      mode === 'attack'
        ? {
            ONE: null as unknown as THREE.TOUCH,
            TWO: THREE.TOUCH.DOLLY_ROTATE,
          }
        : {
            ONE: THREE.TOUCH.ROTATE,
            TWO: THREE.TOUCH.DOLLY_PAN,
          };

    if (mode === 'orbit') {
      this.reticleMesh.visible = false;
      this.isLaserFiring = false;
      this.laserBeamGroup.visible = false;
      this.laserRing.visible = false;
      soundEngine.stopLaserBeamSound();
      this.renderer.domElement.style.cursor = 'grab';
    } else {
      this.renderer.domElement.style.cursor = 'crosshair';
    }
  }

  public setCameraPreset(preset: CameraPreset) {
    this.camPresetActive = true;
    if (preset === 'aerial') {
      this.camTargetPos.set(62, 48, 72);
      this.camTargetLook.set(0, 3, 0);
    } else if (preset === 'low') {
      this.camTargetPos.set(34, 14, 40);
      this.camTargetLook.set(0, 6, -4);
    } else if (
      preset === 'godzilla' ||
      preset === 'dialga' ||
      preset === 'pikachu' ||
      preset === 'eternatus'
    ) {
      if (this.creatureManager) {
        const pose = this.creatureManager.getCreaturePose(preset);
        this.creatureManager.triggerCreature(preset);
        this.camTargetPos.set(
          pose.pos.x + pose.viewDist * 0.72,
          pose.height + pose.viewDist * 0.25,
          pose.pos.z + pose.viewDist * 0.85
        );
        this.camTargetLook.set(pose.pos.x, pose.height * 0.78, pose.pos.z);
      }
    } else if (preset === 'landmark') {
      const realLm = this.currentRealGeo?.matchedLandmarks[0];
      if (realLm) {
        const [lx, lz] = realLm.position;
        this.camTargetPos.set(lx + 24, 22, lz + 26);
        this.camTargetLook.set(lx, 7, lz);
      } else if (this.builtCity && this.builtCity.buildings.length > 0) {
        let bestB = this.builtCity.buildings[0];
        let bestTop = 0;
        for (const b of this.builtCity.buildings) {
          if (b.destroyed) continue;
          const topSeg = b.segments[b.segments.length - 1];
          const topY = topSeg ? topSeg.basePosition.y + topSeg.halfExtents.y : 0;
          if (topY > bestTop) {
            bestTop = topY;
            bestB = b;
          }
        }
        this.camTargetPos.set(bestB.center.x + 24, Math.max(18, bestTop + 10), bestB.center.z + 26);
        this.camTargetLook.set(bestB.center.x, Math.max(4, bestTop * 0.45), bestB.center.z);
      } else {
        this.camTargetPos.set(28, 22, 30);
        this.camTargetLook.set(0, 6, 0);
      }
    }
  }

  private clearCurrentCity() {
    soundEngine.stopLaserBeamSound();
    if (this.creatureManager) {
      this.scene.remove(this.creatureManager.group);
      this.creatureManager.dispose();
      this.creatureManager = null;
    }
    if (this.builtCity) {
      this.scene.remove(this.builtCity.cityGroup);
      this.builtCity.disposables.geometries.forEach((g) => g.dispose());
      this.builtCity.disposables.materials.forEach((m) => m.dispose());
      this.builtCity = null;
    }
    if (this.matLib) {
      this.matLib.dispose();
      this.matLib = null;
    }

    this.projectiles.forEach((p) => this.fxGroup.remove(p.mesh));
    this.projectiles = [];
    this.shockwaves.forEach((s) => {
      this.fxGroup.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    });
    this.shockwaves = [];
    this.flashCores.forEach((f) => {
      this.fxGroup.remove(f.mesh);
      f.mesh.geometry.dispose();
      (f.mesh.material as THREE.Material).dispose();
    });
    this.flashCores = [];
    this.mushroomClouds.forEach((m) => this.fxGroup.remove(m.group));
    this.mushroomClouds = [];
    this.earthquakes.forEach((e) => this.fxGroup.remove(e.ringMesh));
    this.earthquakes = [];
    this.tornadoes.forEach((t) => this.fxGroup.remove(t.group));
    this.tornadoes = [];
    this.blackholes.forEach((b) => this.fxGroup.remove(b.group));
    this.blackholes = [];
    this.antigravities.forEach((a) => this.fxGroup.remove(a.ring));
    this.antigravities = [];
    this.transientFx.forEach((fx) => this.fxGroup.remove(fx.obj));
    this.transientFx = [];
    this.delayedStrikes = [];
    this.craters.forEach((c) => {
      this.fxGroup.remove(c);
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    });
    this.craters = [];
    this.fissures.forEach((f) => {
      this.fxGroup.remove(f);
      f.geometry.dispose();
      (f.material as THREE.Material).dispose();
    });
    this.fissures = [];

    for (let i = 0; i < this.MAX_DEBRIS; i++) {
      this.debrisPool[i].active = false;
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.debrisInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.debrisInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      this.particlePool[i].active = false;
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.MAX_RUBBLE; i++) {
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.rubbleInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.rubbleInstanced.instanceMatrix.needsUpdate = true;
    this.rubbleCursor = 0;

    this.isLaserFiring = false;
    this.laserBeamGroup.visible = false;
    this.laserRing.visible = false;
  }

  private bindEvents() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('blur', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebGLContextError?.('3D 그래픽 컨텍스트가 일시 중단되었습니다.');
  };

  private updateRayFromEvent(clientX: number, clientY: number): THREE.Vector3 | null {
    if (!this.builtCity) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const targets: THREE.Object3D[] = [this.builtCity.groundCollider];
    for (const seg of this.builtCity.segments) {
      if (!seg.destroyed) targets.push(seg.mesh);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      return hits[0].point;
    }

    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(groundPlane, out)) {
      out.x = THREE.MathUtils.clamp(out.x, -82, 82);
      out.z = THREE.MathUtils.clamp(out.z, -82, 82);
      return out;
    }
    return null;
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.interactionMode !== 'attack') return;
    const pt = this.updateRayFromEvent(e.clientX, e.clientY);
    if (pt) {
      this.hoverPoint.copy(pt);
      this.hasHoverPoint = true;
      this.reticleMesh.visible = true;
      this.reticleMesh.position.set(pt.x, Math.max(0.16, pt.y + 0.14), pt.z);
    } else {
      this.hasHoverPoint = false;
      this.reticleMesh.visible = false;
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.interactionMode !== 'attack' || e.button !== 0) return;
    this.isPointerDown = true;
    this.pointerDownPos.set(e.clientX, e.clientY);

    const pt = this.updateRayFromEvent(e.clientX, e.clientY);
    if (pt) {
      this.hoverPoint.copy(pt);
      this.hasHoverPoint = true;
      if (this.activeWeapon === 'laser') {
        this.isLaserFiring = true;
        this.laserBeamGroup.visible = true;
        this.laserRing.visible = true;
        soundEngine.startLaserBeamSound();
        this.aimLaserAt(pt);
        this.fireWeaponAt(pt);
      } else {
        this.fireWeaponAt(pt);
      }
    }
  };

  private onPointerUp = () => {
    this.isPointerDown = false;
    this.isLaserFiring = false;
    this.laserBeamGroup.visible = false;
    this.laserRing.visible = false;
    soundEngine.stopLaserBeamSound();
  };

  private getEffectiveCooldownMs(spec: WeaponSpec): number {
    if (!this.isLowFpsProtected) return 0;
    return spec.id === 'laser'
      ? 160
      : Math.max(260, Math.min(spec.cooldownMs, 850));
  }

  public fireWeaponAt(target: THREE.Vector3) {
    const spec = WEAPON_MAP[this.activeWeapon];
    if (!spec) return;

    const now = performance.now();
    const effectiveCooldownMs = this.getEffectiveCooldownMs(spec);
    if (effectiveCooldownMs > 0 && now - this.lastShotTime < effectiveCooldownMs) return;
    this.lastShotTime = now;
    this.shotsFired += 1;
    this.statsDirty = true;

    soundEngine.playWeaponLaunch(spec.id);

    if (spec.id === 'missile') {
      for (let i = 0; i < 3; i++) {
        const spread = i === 0 ? 0 : 1.4;
        const offsetX = (Math.random() - 0.5) * spread * 2;
        const offsetZ = (Math.random() - 0.5) * spread * 2;
        const strikePt = new THREE.Vector3(
          target.x + offsetX,
          Math.max(0, target.y),
          target.z + offsetZ
        );
        const startPt = new THREE.Vector3(
          strikePt.x + (Math.random() - 0.5) * 18 - 10,
          48 + i * 4,
          strikePt.z + 24
        );
        this.spawnProjectile('missile', startPt, strikePt, 62);
      }
    } else if (spec.id === 'meteor') {
      const strikePt = new THREE.Vector3(target.x, Math.max(0, target.y), target.z);
      const startPt = new THREE.Vector3(target.x - 32, Math.max(76, target.y + 52), target.z - 22);
      this.spawnProjectile('meteor', startPt, strikePt, 48);
    } else if (spec.id === 'laser') {
      this.aimLaserAt(target);
      this.applyExplosionDamage(target, 5.2, spec.damage, spec.impulse, '#ef4444', false);
      this.spawnFlashCore(target, 3.2, '#fecaca', 0.14);
      this.spawnParticles(target, 7, 0xef4444, 9, 1.0);
      this.flashLight.position.set(target.x, Math.max(3, target.y + 3), target.z);
      this.flashLight.color.set('#ef4444');
      this.flashLight.intensity = 16;
      if (target.y < 1.2) this.addScorchCrater(target, 3.8);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
    } else if (spec.id === 'nuke') {
      const strikePt = new THREE.Vector3(target.x, Math.max(0, target.y), target.z);
      const startPt = new THREE.Vector3(target.x, Math.max(82, target.y + 58), target.z + 10);
      this.spawnProjectile('nuke_bomb', startPt, strikePt, 44);
    } else if (spec.id === 'earthquake') {
      this.spawnEarthquake(new THREE.Vector3(target.x, 0, target.z), spec.blastRadius);
    } else if (spec.id === 'tornado') {
      this.spawnTornado(new THREE.Vector3(target.x, 0, target.z));
    } else if (spec.id === 'virus') {
      this.spawnVirusInfection(target, spec.blastRadius);
    } else if (spec.id === 'blackhole') {
      this.spawnBlackHole(new THREE.Vector3(target.x, Math.max(6, target.y + 5), target.z), spec.blastRadius);
    } else if (spec.id === 'blizzard') {
      this.spawnBlizzard(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'railgun') {
      this.fireRailgun(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'carpet_bomb') {
      this.fireCarpetBomb(target, spec.damage, spec.impulse);
    } else if (spec.id === 'lightning_storm') {
      this.fireLightningStorm(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'antigravity') {
      this.spawnAntiGravity(new THREE.Vector3(target.x, 0.3, target.z), spec.blastRadius);
    } else if (spec.id === 'volcano') {
      this.fireVolcano(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'cluster_bomb') {
      this.fireClusterBomb(target, spec.damage, spec.impulse);
    } else if (spec.id === 'sonic_boom') {
      this.fireSonicBoom(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'solar_flare') {
      this.fireSolarFlare(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'emp_storm') {
      this.fireEmpStorm(target, spec.blastRadius, spec.damage, spec.impulse);
    }
  }

  private spawnProjectile(
    kind: ProjectileEntity['kind'],
    start: THREE.Vector3,
    target: THREE.Vector3,
    speed: number,
    customVel?: THREE.Vector3,
    gravity = 0
  ) {
    const group = new THREE.Group();
    if (kind === 'missile' || kind === 'carpet' || kind === 'submunition') {
      const col = kind === 'submunition' ? '#fb7185' : '#f97316';
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.26, kind === 'submunition' ? 1.4 : 2.2, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 })
      );
      body.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.65, 8),
        new THREE.MeshBasicMaterial({ color: col })
      );
      tip.rotation.x = Math.PI / 2;
      tip.position.z = kind === 'submunition' ? 0.95 : 1.45;
      const thruster = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 1.1, 8),
        new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9 })
      );
      thruster.rotation.x = -Math.PI / 2;
      thruster.position.z = -1.55;
      group.add(body, tip, thruster);
    } else if (kind === 'meteor' || kind === 'lava') {
      const isLava = kind === 'lava';
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(isLava ? 0.95 : 2.3, 1),
        new THREE.MeshStandardMaterial({
          color: isLava ? '#7c2d12' : '#3b251e',
          emissive: isLava ? '#f97316' : '#ea580c',
          emissiveIntensity: isLava ? 2.4 : 1.8,
          roughness: 0.9,
        })
      );
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(isLava ? 1.35 : 3.2, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.44 })
      );
      group.add(rock, aura);
    } else {
      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 0.7, 3.6, 12),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.85, roughness: 0.2 })
      );
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.73, 0.73, 0.5, 12),
        new THREE.MeshBasicMaterial({ color: '#eab308' })
      );
      group.add(casing, band);
    }

    group.position.copy(start);
    group.lookAt(target);
    this.fxGroup.add(group);

    const vel = customVel ? customVel.clone() : target.clone().sub(start).normalize().multiplyScalar(speed);
    const weapon: WeaponId =
      kind === 'missile'
        ? 'missile'
        : kind === 'meteor'
          ? 'meteor'
          : kind === 'nuke_bomb'
            ? 'nuke'
            : kind === 'lava'
              ? 'volcano'
              : kind === 'carpet'
                ? 'carpet_bomb'
                : 'cluster_bomb';
    this.projectiles.push({
      kind,
      mesh: group,
      pos: start.clone(),
      target: target.clone(),
      vel,
      gravity,
      weapon,
      trailTimer: 0,
    });
  }

  private spawnFlashCore(pos: THREE.Vector3, maxScale: number, colorHex: string, duration = 0.22) {
    if (this.flashCores.length >= 26) {
      const oldest = this.flashCores.shift();
      if (oldest) {
        this.fxGroup.remove(oldest.mesh);
        oldest.mesh.geometry.dispose();
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    const geo = new THREE.SphereGeometry(1, 14, 12);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.35);
    this.fxGroup.add(mesh);
    this.flashCores.push({ mesh, maxScale, age: 0, duration });
  }

  private spawnShockwave(pos: THREE.Vector3, maxRadius: number, colorHex: string, duration = 0.65) {
    if (this.shockwaves.length >= 26) {
      const oldest = this.shockwaves.shift();
      if (oldest) {
        this.fxGroup.remove(oldest.mesh);
        oldest.mesh.geometry.dispose();
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    const geo = new THREE.RingGeometry(0.75, 1.28, 40);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, Math.max(0.22, pos.y), pos.z);
    this.fxGroup.add(mesh);
    this.shockwaves.push({
      mesh,
      maxRadius,
      age: 0,
      duration,
      color: new THREE.Color(colorHex).getHex(),
    });
  }

  private spawnMushroomCloud(pos: THREE.Vector3) {
    if (this.mushroomClouds.length >= 6) {
      const oldest = this.mushroomClouds.shift();
      if (oldest) this.fxGroup.remove(oldest.group);
    }
    const group = new THREE.Group();
    group.position.set(pos.x, Math.max(0, pos.y * 0.3), pos.z);

    const stemMat = new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#ea580c',
      emissiveIntensity: 1.15,
      roughness: 0.9,
      transparent: true,
      opacity: 0.96,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#fb923c',
      emissive: '#f59e0b',
      emissiveIntensity: 1.35,
      roughness: 0.85,
      transparent: true,
      opacity: 0.96,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      roughness: 0.95,
      transparent: true,
      opacity: 0.78,
    });
    const wilsonMat = new THREE.MeshBasicMaterial({
      color: '#fef3c7',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 4.2, 23, 16), stemMat);
    stem.position.y = 11.5;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(9.0, 18, 14), capMat);
    cap.scale.set(1.38, 0.68, 1.38);
    cap.position.y = 23;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.2, 1.7, 10, 24), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 14.5;
    const wilson = new THREE.Mesh(new THREE.SphereGeometry(14, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), wilsonMat);
    wilson.position.y = 0;

    group.add(stem, cap, ring, wilson);
    group.scale.setScalar(0.2);
    this.fxGroup.add(group);

    this.mushroomClouds.push({
      group,
      stem,
      cap,
      ring,
      wilson,
      age: 0,
      duration: 5.8,
    });
  }

  private spawnEarthquake(origin: THREE.Vector3, maxRadius: number) {
    const geo = new THREE.RingGeometry(0.5, 2.4, 38);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(geo, mat);
    ringMesh.position.set(origin.x, 0.25, origin.z);
    this.fxGroup.add(ringMesh);

    // Jagged tectonic fault lines on ground
    for (let f = 0; f < 5; f++) {
      if (this.fissures.length > 35) {
        const old = this.fissures.shift();
        if (old) {
          this.fxGroup.remove(old);
          old.geometry.dispose();
          (old.material as THREE.Material).dispose();
        }
      }
      const len = 14 + Math.random() * 20;
      const fGeo = new THREE.PlaneGeometry(len, 0.85);
      fGeo.rotateX(-Math.PI / 2);
      const fMat = new THREE.MeshBasicMaterial({
        color: '#1c1026',
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      const fissure = new THREE.Mesh(fGeo, fMat);
      const ang = (f / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      fissure.position.set(
        origin.x + Math.cos(ang) * len * 0.42,
        0.09,
        origin.z + Math.sin(ang) * len * 0.42
      );
      fissure.rotation.y = -ang;
      this.fxGroup.add(fissure);
      this.fissures.push(fissure);
    }

    this.earthquakes.push({
      origin: origin.clone(),
      age: 0,
      duration: 1.85,
      maxRadius,
      damagedBuildings: new Set(),
      ringMesh,
    });
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.3);
  }

  private spawnTornado(pos: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.set(pos.x, 0, pos.z);
    const rings: THREE.Mesh[] = [];

    for (let i = 0; i < 9; i++) {
      const r = 1.4 + i * 0.95;
      const ringGeo = new THREE.TorusGeometry(r, 0.65 + i * 0.14, 8, 20);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? '#5eead4' : '#94a3b8',
        transparent: true,
        opacity: 0.44,
        roughness: 0.9,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 1.2 + i * 3.0;
      group.add(ring);
      rings.push(ring);
    }

    this.fxGroup.add(group);
    const angle = Math.random() * Math.PI * 2;
    this.tornadoes.push({
      group,
      rings,
      pos: pos.clone(),
      vel: new THREE.Vector3(Math.cos(angle) * 9.5, 0, Math.sin(angle) * 9.5),
      age: 0,
      duration: 5.5,
      damageTimer: 0,
    });
  }

  private infectSegment(seg: DestructibleSegment, speed: number) {
    if (seg.destroyed || seg.infected) return;
    seg.infected = true;
    seg.meltProgress = 0;
    seg.meltSpeed = speed;
    seg.meltSporeTimer = 0.05;
    seg.initialScaleX = seg.mesh.scale.x;
    seg.initialScaleY = seg.mesh.scale.y;
    seg.initialScaleZ = seg.mesh.scale.z;
    seg.initialPosY = seg.mesh.position.y;

    if (!seg.materialCloned) {
      const cloned = (seg.mesh.material as THREE.MeshStandardMaterial).clone();
      seg.mesh.material = cloned;
      seg.materialCloned = true;
    }
    const mat = seg.mesh.material as THREE.MeshStandardMaterial;
    mat.color.lerp(_color.setHex(0x4ade80), 0.48);
    mat.emissive.setHex(0x22c55e);
    mat.emissiveIntensity = 0.75;
  }

  private spawnVirusInfection(center: THREE.Vector3, radius: number) {
    if (!this.builtCity) return;
    this.spawnShockwave(center, radius * 1.1, '#4ade80', 0.7);
    this.spawnFlashCore(center, 4.4, '#a3e635', 0.25);
    this.spawnParticles(center, 20, 0x22c55e, 10, 1.8);
    this.spawnParticles(center, 12, 0xa855f7, 7, 1.4);
    this.flashLight.position.set(center.x, Math.max(4, center.y + 4), center.z);
    this.flashLight.color.set('#4ade80');
    this.flashLight.intensity = 18;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);

    const radiusSq = radius * radius;
    for (const b of this.builtCity.buildings) {
      if (b.destroyed) continue;
      // Check if any intact segment or building footprint is inside virus cloud radius
      const dxB = b.center.x - center.x;
      const dzB = b.center.z - center.z;
      let hitBuilding = dxB * dxB + dzB * dzB <= radiusSq;

      if (!hitBuilding) {
        for (const seg of b.segments) {
          if (seg.destroyed) continue;
          seg.mesh.getWorldPosition(seg.worldPos);
          const dx = seg.worldPos.x - center.x;
          const dy = seg.worldPos.y - center.y;
          const dz = seg.worldPos.z - center.z;
          if (dx * dx + dy * dy + dz * dz <= radiusSq) {
            hitBuilding = true;
            break;
          }
        }
      }

      if (hitBuilding) {
        // Always infect topmost intact segment first so building melts from the roof downward!
        let topSeg: DestructibleSegment | null = null;
        let maxTopY = -Infinity;
        for (const seg of b.segments) {
          if (seg.destroyed) continue;
          const topY = seg.basePosition.y + seg.halfExtents.y;
          if (topY > maxTopY) {
            maxTopY = topY;
            topSeg = seg;
          }
        }
        if (topSeg && !topSeg.infected) {
          this.infectSegment(topSeg, 0.34 + Math.random() * 0.14);
        }
      }
    }
  }

  private spawnBlackHole(pos: THREE.Vector3, radius: number) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 18, 16),
      new THREE.MeshBasicMaterial({ color: '#05030a' })
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(2.85, 16, 14),
      new THREE.MeshBasicMaterial({
        color: '#8b5cf6',
        transparent: true,
        opacity: 0.38,
        side: THREE.BackSide,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.4, 0.48, 10, 32),
      new THREE.MeshBasicMaterial({
        color: '#c084fc',
        transparent: true,
        opacity: 0.85,
      })
    );
    ring.rotation.x = Math.PI * 0.42;
    group.add(core, halo, ring);
    this.fxGroup.add(group);

    this.blackholes.push({
      group,
      ring,
      pos: pos.clone(),
      radius,
      age: 0,
      duration: 2.1,
      detonated: false,
    });
    this.flashLight.position.copy(pos);
    this.flashLight.color.set('#8b5cf6');
    this.flashLight.intensity = 20;
  }

  private spawnBlizzard(center: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const domeGeo = new THREE.SphereGeometry(radius, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const domeMat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(center.x, 0.1, center.z);
    this.fxGroup.add(dome);
    this.transientFx.push({ obj: dome, age: 0, duration: 1.3, kind: 'dome' });

    this.spawnShockwave(center, radius, '#38bdf8', 0.75);
    this.spawnParticles(center, 36, 0xe0f2fe, 14, 1.9);
    this.spawnParticles(center, 18, 0x38bdf8, 11, 2.2);

    if (this.builtCity) {
      const rSq = radius * radius;
      for (const seg of this.builtCity.segments) {
        if (seg.destroyed) continue;
        seg.mesh.getWorldPosition(seg.worldPos);
        const dx = seg.worldPos.x - center.x;
        const dz = seg.worldPos.z - center.z;
        if (dx * dx + dz * dz <= rSq) {
          if (!seg.materialCloned) {
            seg.mesh.material = (seg.mesh.material as THREE.MeshStandardMaterial).clone();
            seg.materialCloned = true;
          }
          const mat = seg.mesh.material as THREE.MeshStandardMaterial;
          mat.color.lerp(_color.setHex(0xbae6fd), 0.52);
          mat.emissive.setHex(0x0284c7);
          mat.emissiveIntensity = 0.25;
        }
      }
    }

    this.applyExplosionDamage(center, radius, damage, impulse, '#38bdf8', false);
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.05);
  }

  private fireRailgun(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const camUp = _v1.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const camFwd = _v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const origin = _v3
      .copy(this.camera.position)
      .addScaledVector(camFwd, 3.6)
      .addScaledVector(camUp, -1.6);

    const dist = Math.max(2, origin.distanceTo(target)) + 28;
    const beamGroup = new THREE.Group();
    const coreGeo = new THREE.CylinderGeometry(0.24, 0.24, dist, 10);
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, dist * 0.5);
    const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: '#ecfeff' }));

    const outerGeo = new THREE.CylinderGeometry(0.85, 0.85, dist, 12);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, dist * 0.5);
    const outer = new THREE.Mesh(
      outerGeo,
      new THREE.MeshBasicMaterial({
        color: '#06b6d4',
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    beamGroup.add(core, outer);
    beamGroup.position.copy(origin);
    beamGroup.lookAt(target);
    this.fxGroup.add(beamGroup);
    this.transientFx.push({ obj: beamGroup, age: 0, duration: 0.36, kind: 'beam' });

    this.spawnFlashCore(target, 6.2, '#cffafe', 0.24);
    this.spawnShockwave(target, radius * 1.4, '#06b6d4', 0.45);
    this.spawnParticles(target, 24, 0x22d3ee, 18, 1.8);
    this.applyExplosionDamage(target, radius, damage, impulse, '#06b6d4', true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.6);
  }

  private fireCarpetBomb(target: THREE.Vector3, damage: number, impulse: number) {
    const camFwd = _v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    camFwd.y = 0;
    if (camFwd.lengthSq() < 0.01) camFwd.set(0, 0, -1);
    camFwd.normalize();

    for (let i = 0; i < 10; i++) {
      const along = (i - 4.5) * 4.4;
      const side = (Math.random() - 0.5) * 5.0;
      const strikePt = new THREE.Vector3(
        target.x + camFwd.x * along - camFwd.z * side,
        Math.max(0, target.y * 0.4),
        target.z + camFwd.z * along + camFwd.x * side
      );
      const startPt = new THREE.Vector3(
        strikePt.x - camFwd.x * 16,
        54 + i * 2.5,
        strikePt.z - camFwd.z * 16
      );
      this.spawnProjectile('carpet', startPt, strikePt, 66);
      this.delayedStrikes.push({
        delay: 0.55 + i * 0.06,
        pos: strikePt,
        weapon: 'carpet_bomb',
        radius: 6.5,
        damage: damage * 0.65,
        impulse,
        color: '#fb923c',
      });
    }
  }

  private fireLightningStorm(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
      const dist = i === 0 ? 0 : 4 + Math.random() * (radius * 0.72);
      const pt = new THREE.Vector3(
        target.x + Math.cos(ang) * dist,
        i === 0 ? Math.max(0, target.y) : 0.4,
        target.z + Math.sin(ang) * dist
      );

      // Jagged multi-segment lightning bolt from sky
      const boltGroup = new THREE.Group();
      const segs = 6;
      let curX = pt.x + (Math.random() - 0.5) * 8;
      let curY = 72;
      let curZ = pt.z + (Math.random() - 0.5) * 8;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const nextX = THREE.MathUtils.lerp(curX, pt.x, t) + (s === segs ? 0 : (Math.random() - 0.5) * 4.2);
        const nextY = THREE.MathUtils.lerp(72, pt.y, t);
        const nextZ = THREE.MathUtils.lerp(curZ, pt.z, t) + (s === segs ? 0 : (Math.random() - 0.5) * 4.2);
        const segLen = Math.hypot(nextX - curX, nextY - curY, nextZ - curZ);
        const cylGeo = new THREE.CylinderGeometry(0.28, 0.36, segLen, 6);
        cylGeo.rotateX(Math.PI / 2);
        const cyl = new THREE.Mesh(
          cylGeo,
          new THREE.MeshBasicMaterial({ color: s % 2 === 0 ? '#fef08a' : '#facc15' })
        );
        cyl.position.set((curX + nextX) * 0.5, (curY + nextY) * 0.5, (curZ + nextZ) * 0.5);
        cyl.lookAt(nextX, nextY, nextZ);
        boltGroup.add(cyl);
        curX = nextX;
        curY = nextY;
        curZ = nextZ;
      }
      this.fxGroup.add(boltGroup);
      this.transientFx.push({ obj: boltGroup, age: 0, duration: 0.32 + i * 0.04, kind: 'bolt' });

      this.spawnFlashCore(pt, 4.2, '#fef9c3', 0.22);
      this.spawnParticles(pt, 10, 0xfacc15, 13, 1.5);
      this.applyExplosionDamage(pt, 7.2, damage * 0.72, impulse, '#facc15', i === 0);
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.75);
  }

  private spawnAntiGravity(origin: THREE.Vector3, radius: number) {
    const ringGeo = new THREE.RingGeometry(1.0, radius, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#c084fc',
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.position.copy(origin);
    this.fxGroup.add(ring);

    this.antigravities.push({
      origin: origin.clone(),
      ring,
      radius,
      age: 0,
      duration: 1.25,
      slammed: false,
    });
    this.spawnParticles(origin, 22, 0xc084fc, 12, 1.7);
  }

  private fireVolcano(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const base = new THREE.Vector3(target.x, 0.2, target.z);
    this.spawnFlashCore(base, 7.5, '#fb923c', 0.34);
    this.spawnShockwave(base, radius, '#ea580c', 0.75);
    this.spawnParticles(base, 36, 0xf97316, 18, 2.5);
    this.addScorchCrater(base, 9.5);
    this.applyExplosionDamage(base, radius * 0.78, damage, impulse, '#ea580c', true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.1);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
      const horiz = 9 + Math.random() * 14;
      const vel = new THREE.Vector3(
        Math.cos(ang) * horiz,
        24 + Math.random() * 14,
        Math.sin(ang) * horiz
      );
      const start = new THREE.Vector3(base.x, 2.0, base.z);
      const roughTarget = new THREE.Vector3(base.x + vel.x * 1.4, 0, base.z + vel.z * 1.4);
      this.spawnProjectile('lava', start, roughTarget, 0, vel, 28);
    }
  }

  private fireClusterBomb(target: THREE.Vector3, damage: number, impulse: number) {
    const airBurstPt = new THREE.Vector3(target.x, Math.max(16, target.y + 14), target.z);
    this.spawnFlashCore(airBurstPt, 5.2, '#fda4af', 0.24);
    this.spawnParticles(airBurstPt, 18, 0xf43f5e, 14, 1.6);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const r = 4.5 + Math.random() * 7.5;
      const subTarget = new THREE.Vector3(
        target.x + Math.cos(ang) * r,
        Math.max(0, target.y * 0.35),
        target.z + Math.sin(ang) * r
      );
      this.spawnProjectile('submunition', airBurstPt.clone(), subTarget, 42);
    }
    this.applyExplosionDamage(target, 6.5, damage * 0.55, impulse * 0.8, '#f43f5e', true);
  }

  private fireSonicBoom(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    this.spawnShockwave(target, radius * 1.18, '#22d3ee', 0.45);
    this.spawnShockwave(new THREE.Vector3(target.x, target.y + 3, target.z), radius * 0.85, '#e0f2fe', 0.35);
    this.spawnFlashCore(target, 5.2, '#cffafe', 0.18);
    this.spawnParticles(target, 24, 0x22d3ee, 20, 1.8);
    this.applyExplosionDamage(target, radius, damage, impulse, '#22d3ee', true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.85);
  }

  private fireSolarFlare(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const colGeo = new THREE.CylinderGeometry(4.2, 5.4, 96, 18);
    const colMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(colGeo, colMat);
    pillar.position.set(target.x, 48, target.z);
    this.fxGroup.add(pillar);
    this.transientFx.push({ obj: pillar, age: 0, duration: 0.65, kind: 'pillar' });

    this.spawnFlashCore(target, 9.5, '#fffbeb', 0.32);
    this.spawnShockwave(target, radius * 1.15, '#fbbf24', 0.7);
    this.spawnParticles(target, 34, 0xfbbf24, 18, 2.6);
    this.addScorchCrater(new THREE.Vector3(target.x, 0, target.z), 11);
    this.applyExplosionDamage(target, radius, damage, impulse, '#fbbf24', true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.4);
  }

  private fireEmpStorm(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    this.spawnShockwave(target, radius * 1.22, '#60a5fa', 0.62);
    this.spawnFlashCore(target, 7.0, '#dbeafe', 0.24);
    this.spawnParticles(target, 32, 0x60a5fa, 18, 2.0);
    this.applyExplosionDamage(target, radius, damage, impulse, '#60a5fa', true);
    this.flingCarsNear(target, radius * 1.65, impulse * 1.35);
    this.builtCity?.pedestrianSystem?.flingNear(target, radius * 1.5, impulse);
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.5);
  }

  private addScorchCrater(pos: THREE.Vector3, radius: number) {
    if (!this.matLib) return;
    if (this.craters.length > 56) {
      const oldest = this.craters.shift();
      if (oldest) {
        this.fxGroup.remove(oldest);
        oldest.geometry.dispose();
        (oldest.material as THREE.Material).dispose();
      }
    }
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: this.matLib.scorchTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.08, pos.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.fxGroup.add(mesh);
    this.craters.push(mesh);
  }

  private spawnRubbleMound(pos: THREE.Vector3, colorHex: number, count = 4) {
    for (let i = 0; i < count; i++) {
      const idx = this.rubbleCursor;
      this.rubbleCursor = (this.rubbleCursor + 1) % this.MAX_RUBBLE;

      const s = 0.55 + Math.random() * 0.95;
      _dummy.position.set(
        pos.x + (Math.random() - 0.5) * 3.4,
        s * 0.34,
        pos.z + (Math.random() - 0.5) * 3.4
      );
      _dummy.rotation.set(Math.random() * 2, Math.random() * 6, Math.random() * 2);
      _dummy.scale.set(s * 1.2, s * 0.52, s * 1.1);
      _dummy.updateMatrix();
      this.rubbleInstanced.setMatrixAt(idx, _dummy.matrix);
      // Mix dark charred concrete with fragment color
      _color.setHex(i % 2 === 0 ? 0x334155 : colorHex).multiplyScalar(0.75);
      this.rubbleInstanced.setColorAt(idx, _color);
    }
    this.rubbleInstanced.instanceMatrix.needsUpdate = true;
    if (this.rubbleInstanced.instanceColor) this.rubbleInstanced.instanceColor.needsUpdate = true;
  }

  private spawnDebrisBurst(origin: THREE.Vector3, count: number, colorHex: number, impulse: number) {
    for (let i = 0; i < count; i++) {
      const item = this.debrisPool[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.MAX_DEBRIS;

      item.active = true;
      item.pos.set(
        origin.x + (Math.random() - 0.5) * 2.2,
        Math.max(0.5, origin.y + (Math.random() - 0.5) * 2.2),
        origin.z + (Math.random() - 0.5) * 2.2
      );
      const theta = Math.random() * Math.PI * 2;
      const spd = impulse * (0.35 + Math.random() * 0.85);
      item.vel.set(
        Math.cos(theta) * spd * 0.65,
        spd * (0.45 + Math.random() * 0.85),
        Math.sin(theta) * spd * 0.65
      );
      item.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      item.angVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      const s = 0.42 + Math.random() * 0.88;
      item.scale.set(s, s * (0.6 + Math.random() * 0.7), s);
      item.color = colorHex;
      item.life = 0;
      item.maxLife = 2.8 + Math.random() * 2.2;
    }
  }

  private spawnParticles(origin: THREE.Vector3, count: number, colorHex: number, speed: number, baseScale = 1.4) {
    for (let i = 0; i < count; i++) {
      const p = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.MAX_PARTICLES;

      p.active = true;
      p.pos.set(
        origin.x + (Math.random() - 0.5) * 1.6,
        Math.max(0.3, origin.y + (Math.random() - 0.5) * 1.4),
        origin.z + (Math.random() - 0.5) * 1.6
      );
      const angle = Math.random() * Math.PI * 2;
      const horiz = Math.random() * speed * 0.6;
      p.vel.set(Math.cos(angle) * horiz, speed * (0.32 + Math.random() * 0.85), Math.sin(angle) * horiz);
      p.scale = baseScale * (0.6 + Math.random() * 0.8);
      p.growRate = 1.6 + Math.random() * 1.8;
      p.color = colorHex;
      p.life = 0;
      p.maxLife = 0.6 + Math.random() * 0.9;
    }
  }

  /**
   * True 3D localized blast check! Computes signed distance from explosion center (x, y, z)
   * to the nearest point inside each segment's 3D bounding box volume.
   * Attacking only the upper floors of a skyscraper destroys ONLY those upper floors!
   */
  private applyExplosionDamage(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    impulse: number,
    shockwaveColor: string,
    spawnWave = true
  ) {
    if (!this.builtCity) return;

    if (spawnWave) {
      this.spawnShockwave(center, radius * 1.12, shockwaveColor, 0.55);
      this.flashLight.position.set(center.x, Math.max(4, center.y + 4), center.z);
      this.flashLight.color.set(shockwaveColor);
      this.flashLight.intensity = 22;
    }

    let anyCollapsed = false;
    const affectedBuildingIds = new Set<string>();
    const radiusSq = radius * radius;

    for (const seg of this.builtCity.segments) {
      if (seg.destroyed) continue;
      seg.mesh.getWorldPosition(seg.worldPos);
      seg.mesh.getWorldQuaternion(_quat);
      _v1.subVectors(center, seg.worldPos).applyQuaternion(_quat.invert());

      // Exact 3D OBB closest-point distance in segment local space
      const dx = Math.max(0, Math.abs(_v1.x) - seg.halfExtents.x);
      const dy = Math.max(0, Math.abs(_v1.y) - seg.halfExtents.y);
      const dz = Math.max(0, Math.abs(_v1.z) - seg.halfExtents.z);
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq > radiusSq) continue;

      const dist = Math.sqrt(distSq);
      const falloff = Math.max(0.15, 1 - dist / radius);
      const dealt = damage * falloff;
      this.damageSegment(seg, dealt, center, impulse * falloff);
      if (seg.destroyed) {
        anyCollapsed = true;
        affectedBuildingIds.add(seg.buildingId);
      }
    }

    // Fling nearby live traffic cars & sidewalk pedestrians into the air!
    this.flingCarsNear(center, radius * 1.35, impulse);
    this.builtCity.pedestrianSystem?.flingNear(center, radius * 1.45, impulse);

    // Cascade settling: ONLY drop unsupported floors directly above a destroyed lower floor
    if (affectedBuildingIds.size > 0) {
      this.updateUnsupportedSettling(affectedBuildingIds);
    }

    if (anyCollapsed) {
      soundEngine.playBuildingCollapse();
    }
    this.checkLandmarkStatus();
    this.statsDirty = true;
  }

  /**
   * When a lower story in a column is destroyed, upper stories lose vertical support
   * and drop downward by gravity onto the remaining lower story (or ground), WITHOUT
   * deleting untouched upper stories!
   */
  private updateUnsupportedSettling(buildingIds: Set<string>) {
    if (!this.builtCity) return;
    for (const b of this.builtCity.buildings) {
      if (!buildingIds.has(b.id) || b.destroyed) continue;

      const intact = b.segments
        .filter((s) => !s.destroyed)
        .sort((a, c) => a.floorIndex - c.floorIndex);

      for (const upper of intact) {
        if (upper.floorIndex <= 0) continue;
        // Find highest intact supporting segment underneath horizontally overlapping upper
        let supportTopY = 0;
        for (const lower of intact) {
          if (lower.floorIndex >= upper.floorIndex) break;
          const hDist = Math.hypot(
            lower.basePosition.x - upper.basePosition.x,
            lower.basePosition.z - upper.basePosition.z
          );
          const supportReach =
            Math.max(lower.halfExtents.x, lower.halfExtents.z) +
            Math.max(upper.halfExtents.x, upper.halfExtents.z) * 0.55;
          if (hDist <= supportReach) {
            const top = lower.targetY + lower.halfExtents.y;
            if (top > supportTopY) supportTopY = top;
          }
        }
        const nextTargetY = Math.max(upper.halfExtents.y, supportTopY + upper.halfExtents.y);
        if (upper.targetY - nextTargetY > 0.35) {
          upper.targetY = nextTargetY;
          upper.falling = true;
        }
      }
    }
  }

  private flingCarsNear(center: THREE.Vector3, radius: number, impulse: number) {
    if (!this.builtCity) return;
    const radiusSq = radius * radius;
    for (const car of this.builtCity.trafficCars) {
      if (!car.active) continue;
      const dx = car.pos.x - center.x;
      const dy = car.pos.y - center.y;
      const dz = car.pos.z - center.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < radiusSq) {
        const dist = Math.max(0.5, Math.sqrt(distSq));
        const str = (1 - dist / radius) * impulse * 1.15;
        car.flung = true;
        car.respawnTimer = 4.2 + Math.random() * 2.5;
        car.vel.set(
          (dx / dist) * str * 0.8,
          Math.max(8, str * 0.9),
          (dz / dist) * str * 0.8
        );
        car.angVel.set(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        );
      }
    }
  }

  private damageSegment(
    seg: DestructibleSegment,
    amount: number,
    epicenter: THREE.Vector3,
    impulse: number
  ) {
    if (seg.destroyed) return;
    seg.hp -= amount;

    if (seg.hp <= 0) {
      seg.hp = 0;
      seg.destroyed = true;
      seg.mesh.visible = false;

      seg.mesh.getWorldPosition(_v1);
      this.spawnDebrisBurst(_v1, 10, seg.debrisColor, impulse);
      this.spawnParticles(_v1, 5, 0xf97316, 8.5, 1.45);
      this.spawnParticles(_v1, 5, 0x475569, 5.2, 2.0);
      if (seg.floorIndex <= 1) {
        this.spawnRubbleMound(new THREE.Vector3(_v1.x, 0, _v1.z), seg.debrisColor, 3);
      }
    } else {
      const dmgRatio = 1 - seg.hp / seg.maxHp;
      if (!seg.materialCloned) {
        const cloned = (seg.mesh.material as THREE.MeshStandardMaterial).clone();
        seg.mesh.material = cloned;
        seg.materialCloned = true;
      }
      const mat = seg.mesh.material as THREE.MeshStandardMaterial;
      mat.color.lerp(_color.setHex(0x27272a), dmgRatio * 0.58);

      _v2.subVectors(seg.worldPos, epicenter);
      _v2.y = 0;
      if (_v2.lengthSq() > 0.001) {
        _v2.normalize();
        const tilt = dmgRatio * 0.22;
        seg.mesh.rotation.x = seg.baseRotation.x + _v2.z * tilt;
        seg.mesh.rotation.z = seg.baseRotation.z - _v2.x * tilt;
      }
    }
  }

  private checkLandmarkStatus() {
    if (!this.builtCity) return;
    for (const b of this.builtCity.buildings) {
      if (b.destroyed) continue;
      const allDead = b.segments.every((s) => s.destroyed);
      if (allDead) {
        b.destroyed = true;
        if (b.isLandmark) {
          this.callbacks.onLandmarkDestroyed(b.name);
        }
      }
    }
  }

  private emitStats(force = false) {
    if (!this.builtCity || !this.currentCity) return;
    const now = performance.now();
    if (!force && (!this.statsDirty || now - this.lastStatsEmit < 120)) return;
    this.statsDirty = false;
    this.lastStatsEmit = now;

    const totalSegments = this.builtCity.segments.length;
    let destroyedSegments = 0;
    for (const s of this.builtCity.segments) {
      if (s.destroyed) destroyedSegments++;
    }

    const totalBuildings = this.builtCity.buildings.length;
    let destroyedBuildings = 0;
    for (const b of this.builtCity.buildings) {
      if (b.destroyed) destroyedBuildings++;
    }

    const destructionPercent = totalSegments > 0 ? (destroyedSegments / totalSegments) * 100 : 0;
    const estimatedLossTrillionKRW =
      (destructionPercent / 100) * this.currentCity.estimatedValueTrillionKRW;

    this.callbacks.onStatsChange({
      totalSegments,
      destroyedSegments,
      totalBuildings,
      destroyedBuildings,
      destructionPercent,
      estimatedLossTrillionKRW,
      shotsFired: this.shotsFired,
    });
  }

  private tick = () => {
    if (this.disposed) return;

    const frameNow = performance.now();
    if (this.lastFrameMs > 0) {
      const rawFrameMs = frameNow - this.lastFrameMs;
      if (rawFrameMs > 0 && rawFrameMs < 450) {
        this.smoothedFrameMs = this.smoothedFrameMs * 0.85 + rawFrameMs * 0.15;
      }
    }
    this.lastFrameMs = frameNow;

    const currentFps = 1000 / Math.max(1, this.smoothedFrameMs);
    const lowThreshold = this.isSoftwareGl ? 5 : 24;
    const recoverThreshold = this.isSoftwareGl ? 7.5 : 32;
    if (currentFps < lowThreshold) {
      this.isLowFpsProtected = true;
      this.lowFpsProtectionUntil = frameNow + 1800;
    } else if (
      this.isLowFpsProtected &&
      frameNow >= this.lowFpsProtectionUntil &&
      currentFps >= recoverThreshold
    ) {
      this.isLowFpsProtected = false;
    }

    const dt = Math.min(this.clock.getDelta(), 0.05);

    this.updateCamera(dt);
    this.updateProjectiles(dt);
    this.updateLaser(dt);
    this.updateShockwaves(dt);
    this.updateFlashCores(dt);
    this.updateMushroomClouds(dt);
    this.updateEarthquakes(dt);
    this.updateTornadoes(dt);
    this.updateBlackHoles(dt);
    this.updateAntiGravities(dt);
    this.updateTransientFx(dt);
    this.updateDelayedStrikes(dt);
    this.updateInfectedSegments(dt);
    this.updateFallingSegmentsAndSmoke(dt);
    this.updateTraffic(dt);
    this.builtCity?.pedestrianSystem?.update(dt, this.currentCity?.terrain === 'river');
    this.creatureManager?.update(dt, {
      isSoftwareGl: this.isSoftwareGl,
      onAreaDamage: (center, radius, damage, impulse, colorHex) => {
        this.applyExplosionDamage(center, radius, damage, impulse, colorHex, true);
        this.spawnParticles(center, 10, new THREE.Color(colorHex).getHex(), 11, 1.5);
      },
      onStepShake: (intensity) => {
        this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
      },
    });
    this.updateDebris(dt);
    this.updateParticles(dt);

    if (this.flashLight.intensity > 0.05) {
      this.flashLight.intensity = THREE.MathUtils.damp(this.flashLight.intensity, 0, 8, dt);
    } else {
      this.flashLight.intensity = 0;
    }

    this.emitStats(false);

    if (!this.isSoftwareGl && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateCamera(dt: number) {
    if (this.camPresetActive) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camTargetPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camTargetPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camTargetPos.z, 4.5, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camTargetLook.x, 4.5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camTargetLook.y, 4.5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camTargetLook.z, 4.5, dt);

      if (
        this.camera.position.distanceToSquared(this.camTargetPos) < 0.08 &&
        this.controls.target.distanceToSquared(this.camTargetLook) < 0.04
      ) {
        this.camPresetActive = false;
      }
    }

    this.controls.update();

    if (this.shakeIntensity > 0.02) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 5.5, dt);
    } else {
      this.shakeIntensity = 0;
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.gravity && p.gravity > 0) {
        p.vel.y -= p.gravity * dt;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      p.trailTimer += dt;
      if (p.trailTimer > 0.028) {
        p.trailTimer = 0;
        const trailCol =
          p.kind === 'meteor' || p.kind === 'lava'
            ? 0xf97316
            : p.kind === 'submunition'
              ? 0xf43f5e
              : p.kind === 'missile' || p.kind === 'carpet'
                ? 0xe2e8f0
                : 0xfacc15;
        this.spawnParticles(p.pos, 1, trailCol, 2.2, p.kind === 'meteor' ? 2.1 : 0.9);
      }

      // Check direct surface hit with intact segments OR reaching target 3D point / ground
      let hitPos: THREE.Vector3 | null = null;
      if (this.builtCity && p.kind !== 'nuke_bomb') {
        for (const seg of this.builtCity.segments) {
          if (seg.destroyed) continue;
          seg.mesh.getWorldPosition(seg.worldPos);
          seg.mesh.getWorldQuaternion(_quat);
          _v1.subVectors(p.pos, seg.worldPos).applyQuaternion(_quat.invert());
          if (
            Math.abs(_v1.x) <= seg.halfExtents.x + 0.6 &&
            Math.abs(_v1.y) <= seg.halfExtents.y + 0.6 &&
            Math.abs(_v1.z) <= seg.halfExtents.z + 0.6
          ) {
            hitPos = p.pos.clone();
            break;
          }
        }
      }

      const distToTarget = p.pos.distanceTo(p.target);
      const reachedTarget =
        (p.gravity ? false : distToTarget <= p.vel.length() * dt * 1.15) || p.pos.y <= 0.45;

      if (hitPos || reachedTarget) {
        const impactPoint = hitPos ?? (p.gravity ? p.pos.clone() : p.target.clone());
        impactPoint.y = Math.max(0.15, impactPoint.y);
        this.fxGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
        soundEngine.playImpact(p.weapon);

        if (p.kind === 'missile') {
          this.applyExplosionDamage(impactPoint, 6.2, 135, 19, '#f97316', true);
          this.spawnFlashCore(impactPoint, 4.5, '#fff7ed', 0.2);
          this.spawnParticles(impactPoint, 16, 0xfb923c, 13, 1.7);
          if (impactPoint.y < 1.8) this.addScorchCrater(impactPoint, 4.8);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.9);
        } else if (p.kind === 'carpet') {
          this.applyExplosionDamage(impactPoint, 7.2, 145, 22, '#fb923c', true);
          this.spawnFlashCore(impactPoint, 4.8, '#ffedd5', 0.22);
          this.spawnParticles(impactPoint, 14, 0xf97316, 12, 1.6);
          if (impactPoint.y < 2.0) this.addScorchCrater(impactPoint, 5.2);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.85);
        } else if (p.kind === 'submunition') {
          this.applyExplosionDamage(impactPoint, 6.8, 130, 21, '#f43f5e', true);
          this.spawnFlashCore(impactPoint, 4.2, '#ffe4e6', 0.2);
          this.spawnParticles(impactPoint, 12, 0xf43f5e, 12, 1.5);
          if (impactPoint.y < 2.0) this.addScorchCrater(impactPoint, 4.2);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.7);
        } else if (p.kind === 'lava') {
          this.applyExplosionDamage(impactPoint, 7.6, 155, 22, '#ea580c', true);
          this.spawnFlashCore(impactPoint, 4.5, '#fed7aa', 0.22);
          this.spawnParticles(impactPoint, 14, 0xea580c, 11, 1.6);
          if (impactPoint.y < 2.0) this.addScorchCrater(impactPoint, 4.5);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.65);
        } else if (p.kind === 'meteor') {
          this.applyExplosionDamage(impactPoint, 13.5, 240, 32, '#ef4444', true);
          this.spawnFlashCore(impactPoint, 8.2, '#ffedd5', 0.26);
          this.spawnParticles(impactPoint, 30, 0xf97316, 18, 2.7);
          if (impactPoint.y < 3.0) this.addScorchCrater(impactPoint, 10.5);
          this.shakeIntensity = Math.max(this.shakeIntensity, 2.2);
        } else {
          // Tactical Nuke!
          this.applyExplosionDamage(impactPoint, 28, 480, 48, '#fde047', true);
          this.spawnFlashCore(impactPoint, 14.0, '#ffffff', 0.34);
          this.spawnMushroomCloud(impactPoint);
          this.spawnParticles(impactPoint, 44, 0xfacc15, 23, 3.4);
          this.addScorchCrater(new THREE.Vector3(impactPoint.x, 0, impactPoint.z), 17.5);
          this.shakeIntensity = Math.max(this.shakeIntensity, 3.8);
        }
      }
    }
  }

  private updateLaser(dt: number) {
    if (!this.isLaserFiring || this.activeWeapon !== 'laser' || !this.hasHoverPoint) return;

    this.aimLaserAt(this.hoverPoint);
    this.laserRing.rotation.y += dt * 7;
    const spec = WEAPONS.find((w) => w.id === 'laser')!;
    const now = performance.now();
    const effectiveCooldownMs = this.getEffectiveCooldownMs(spec);
    if (effectiveCooldownMs === 0 || now - this.lastShotTime >= effectiveCooldownMs) {
      this.fireWeaponAt(this.hoverPoint);
    }
  }

  private updateShockwaves(dt: number) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        this.fxGroup.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const radius = THREE.MathUtils.lerp(1, s.maxRadius, 1 - Math.pow(1 - t, 3));
        s.mesh.scale.setScalar(radius);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.88;
      }
    }
  }

  private updateFlashCores(dt: number) {
    for (let i = this.flashCores.length - 1; i >= 0; i--) {
      const f = this.flashCores[i];
      f.age += dt;
      const t = f.age / f.duration;
      if (t >= 1) {
        this.fxGroup.remove(f.mesh);
        f.mesh.geometry.dispose();
        (f.mesh.material as THREE.Material).dispose();
        this.flashCores.splice(i, 1);
      } else {
        const scale = THREE.MathUtils.lerp(0.4, f.maxScale, 1 - Math.pow(1 - t, 2));
        f.mesh.scale.setScalar(scale);
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.pow(1 - t, 1.8);
      }
    }
  }

  private updateMushroomClouds(dt: number) {
    for (let i = this.mushroomClouds.length - 1; i >= 0; i--) {
      const m = this.mushroomClouds[i];
      m.age += dt;
      const t = m.age / m.duration;
      if (t >= 1) {
        this.fxGroup.remove(m.group);
        this.mushroomClouds.splice(i, 1);
      } else {
        const grow = Math.min(1, t * 3.5);
        const s = THREE.MathUtils.lerp(0.2, 1.38, 1 - Math.pow(1 - grow, 3));
        m.group.scale.setScalar(s);
        m.ring.position.y = 10 + t * 15;
        m.cap.rotation.y += dt * 0.45;
        m.wilson.scale.setScalar(1 + t * 1.4);
        (m.wilson.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.44 * (1 - t * 2.2));
        const alpha = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1;
        (m.stem.material as THREE.MeshStandardMaterial).opacity = alpha * 0.92;
        (m.cap.material as THREE.MeshStandardMaterial).opacity = alpha * 0.95;
        (m.ring.material as THREE.MeshStandardMaterial).opacity = alpha * 0.72;
      }
    }
  }

  private updateEarthquakes(dt: number) {
    if (!this.builtCity) return;

    for (let i = this.earthquakes.length - 1; i >= 0; i--) {
      const eq = this.earthquakes[i];
      eq.age += dt;
      const t = eq.age / eq.duration;

      if (t >= 1) {
        this.fxGroup.remove(eq.ringMesh);
        eq.ringMesh.geometry.dispose();
        (eq.ringMesh.material as THREE.Material).dispose();
        for (const seg of this.builtCity.segments) {
          if (!seg.destroyed && !seg.falling) {
            seg.mesh.position.x = seg.basePosition.x;
            seg.mesh.position.z = seg.basePosition.z;
          }
        }
        this.earthquakes.splice(i, 1);
        continue;
      }

      const waveRadius = t * eq.maxRadius;
      eq.ringMesh.scale.setScalar(Math.max(1, waveRadius));
      (eq.ringMesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;

      let anyCollapsed = false;
      const collapsedBuildingIds = new Set<string>();

      for (const seg of this.builtCity.segments) {
        if (seg.destroyed) continue;
        seg.mesh.getWorldPosition(seg.worldPos);
        const dist = Math.hypot(seg.worldPos.x - eq.origin.x, seg.worldPos.z - eq.origin.z);

        if (dist <= waveRadius) {
          const shakeAmp = (1 - t) * 0.42;
          seg.mesh.position.x = seg.basePosition.x + (Math.random() - 0.5) * shakeAmp;
          seg.mesh.position.z = seg.basePosition.z + (Math.random() - 0.5) * shakeAmp;

          // Seismic wave attacks foundation & lower floors hardest!
          if (!eq.damagedBuildings.has(seg.id)) {
            eq.damagedBuildings.add(seg.id);
            const heightResistance = Math.max(0.35, 1 - seg.floorIndex * 0.16);
            const falloff = Math.max(0.22, 1 - dist / eq.maxRadius);
            this.damageSegment(seg, 240 * falloff * heightResistance, eq.origin, 16);
            if (seg.destroyed) {
              anyCollapsed = true;
              collapsedBuildingIds.add(seg.buildingId);
            }
          }
        }
      }

      if (collapsedBuildingIds.size > 0) {
        this.updateUnsupportedSettling(collapsedBuildingIds);
      }
      if (anyCollapsed) {
        soundEngine.playBuildingCollapse();
        this.checkLandmarkStatus();
        this.statsDirty = true;
      }
    }
  }

  private updateTornadoes(dt: number) {
    if (!this.builtCity) return;

    for (let i = this.tornadoes.length - 1; i >= 0; i--) {
      const tor = this.tornadoes[i];
      tor.age += dt;
      if (tor.age >= tor.duration) {
        this.fxGroup.remove(tor.group);
        this.tornadoes.splice(i, 1);
        continue;
      }

      tor.vel.applyAxisAngle(_v1.set(0, 1, 0), dt * 0.55);
      tor.pos.addScaledVector(tor.vel, dt);
      tor.pos.x = THREE.MathUtils.clamp(tor.pos.x, -50, 50);
      tor.pos.z = THREE.MathUtils.clamp(tor.pos.z, -50, 50);
      tor.group.position.copy(tor.pos);

      tor.rings.forEach((ring, idx) => {
        ring.rotation.z += dt * (7.5 + idx * 1.4);
        ring.position.x = Math.sin(tor.age * 4 + idx * 0.6) * (0.4 + idx * 0.25);
      });

      for (let d = 0; d < this.MAX_DEBRIS; d++) {
        const deb = this.debrisPool[d];
        if (!deb.active) continue;
        const dx = tor.pos.x - deb.pos.x;
        const dz = tor.pos.z - deb.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 17 && dist > 0.2) {
          deb.vel.x += (dx / dist) * 36 * dt - (dz / dist) * 26 * dt;
          deb.vel.z += (dz / dist) * 36 * dt + (dx / dist) * 26 * dt;
          deb.vel.y += 28 * dt;
        }
      }

      this.flingCarsNear(tor.pos, 11, 20);
      this.builtCity.pedestrianSystem?.flingNear(tor.pos, 12, 22);

      tor.damageTimer += dt;
      if (tor.damageTimer >= 0.14) {
        tor.damageTimer = 0;
        // Tornado swirls upward along a vertical column along its center
        this.applyExplosionDamage(new THREE.Vector3(tor.pos.x, 8, tor.pos.z), 10.5, 95, 22, '#2dd4bf', false);
        this.spawnParticles(tor.pos, 3, 0x94a3b8, 9, 1.8);
      }
    }
  }

  private updateBlackHoles(dt: number) {
    if (!this.builtCity) return;
    for (let i = this.blackholes.length - 1; i >= 0; i--) {
      const bh = this.blackholes[i];
      bh.age += dt;
      bh.ring.rotation.z += dt * 7.5;
      const pullPulse = 0.92 + Math.sin(bh.age * 10) * 0.12;
      bh.group.scale.setScalar(pullPulse);

      // Pull active debris & nearby cars inward before implosion
      for (let d = 0; d < this.MAX_DEBRIS; d++) {
        const deb = this.debrisPool[d];
        if (!deb.active) continue;
        const dx = bh.pos.x - deb.pos.x;
        const dy = bh.pos.y - deb.pos.y;
        const dz = bh.pos.z - deb.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < bh.radius * 1.4 && dist > 0.3) {
          deb.vel.x += (dx / dist) * 58 * dt - (dz / dist) * 28 * dt;
          deb.vel.y += (dy / dist) * 58 * dt + 14 * dt;
          deb.vel.z += (dz / dist) * 58 * dt + (dx / dist) * 28 * dt;
        }
      }

      if (!bh.detonated && bh.age >= bh.duration * 0.72) {
        bh.detonated = true;
        soundEngine.playImpact('blackhole');
        this.applyExplosionDamage(bh.pos, bh.radius, 340, 38, '#8b5cf6', true);
        this.spawnFlashCore(bh.pos, 10.5, '#ede9fe', 0.3);
        this.spawnParticles(bh.pos, 34, 0x8b5cf6, 20, 2.5);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      }

      if (bh.age >= bh.duration) {
        this.fxGroup.remove(bh.group);
        this.blackholes.splice(i, 1);
      }
    }
  }

  private updateAntiGravities(dt: number) {
    if (!this.builtCity) return;
    for (let i = this.antigravities.length - 1; i >= 0; i--) {
      const ag = this.antigravities[i];
      ag.age += dt;
      const t = ag.age / ag.duration;
      const rSq = ag.radius * ag.radius;

      // Gently float debris & cars upward during first 0.75s, then slam!
      if (!ag.slammed) {
        for (let d = 0; d < this.MAX_DEBRIS; d++) {
          const deb = this.debrisPool[d];
          if (!deb.active) continue;
          const dx = deb.pos.x - ag.origin.x;
          const dz = deb.pos.z - ag.origin.z;
          if (dx * dx + dz * dz < rSq) {
            deb.vel.y += 42 * dt;
          }
        }
        (ag.ring.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - t * 0.5);
        if (ag.age >= ag.duration * 0.65) {
          ag.slammed = true;
          this.applyExplosionDamage(ag.origin, ag.radius, 195, 32, '#c084fc', true);
          this.spawnFlashCore(ag.origin, 7.0, '#f3e8ff', 0.25);
          this.spawnParticles(ag.origin, 28, 0xc084fc, 16, 2.0);
          this.shakeIntensity = Math.max(this.shakeIntensity, 2.0);
        }
      }

      if (ag.age >= ag.duration) {
        this.fxGroup.remove(ag.ring);
        ag.ring.geometry.dispose();
        (ag.ring.material as THREE.Material).dispose();
        this.antigravities.splice(i, 1);
      }
    }
  }

  private updateTransientFx(dt: number) {
    for (let i = this.transientFx.length - 1; i >= 0; i--) {
      const fx = this.transientFx[i];
      fx.age += dt;
      const t = fx.age / fx.duration;
      if (t >= 1) {
        this.fxGroup.remove(fx.obj);
        this.transientFx.splice(i, 1);
      } else {
        if (fx.kind === 'dome' || fx.kind === 'pillar' || fx.kind === 'beam') {
          fx.obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
              if (mat && mat.transparent) {
                mat.opacity = Math.max(0, (1 - t) * 0.72);
              }
            }
          });
        }
      }
    }
  }

  private updateDelayedStrikes(dt: number) {
    for (let i = this.delayedStrikes.length - 1; i >= 0; i--) {
      const ds = this.delayedStrikes[i];
      ds.delay -= dt;
      if (ds.delay <= 0) {
        this.delayedStrikes.splice(i, 1);
        this.spawnParticles(ds.pos, 6, 0xfb923c, 10, 1.3);
      }
    }
  }

  private updateInfectedSegments(dt: number) {
    if (!this.builtCity) return;
    let anyMeltedCompletely = false;

    for (const b of this.builtCity.buildings) {
      if (b.destroyed) continue;

      let buildingChanged = false;
      for (const seg of b.segments) {
        if (seg.destroyed || !seg.infected) continue;

        seg.meltProgress = (seg.meltProgress ?? 0) + dt * (seg.meltSpeed ?? 0.36);
        const p = Math.min(1, seg.meltProgress);

        // Top-down melting: keep bottom face anchored while top edge dissolves downward
        const initSX = seg.initialScaleX ?? 1;
        const initSY = seg.initialScaleY ?? 1;
        const initSZ = seg.initialScaleZ ?? 1;
        const initPosY = seg.initialPosY ?? seg.basePosition.y;
        const sag = 1 + Math.sin(p * Math.PI) * 0.14;

        seg.mesh.scale.set(initSX * sag, initSY * Math.max(0.01, 1 - p), initSZ * sag);
        seg.mesh.position.y = initPosY - seg.halfExtents.y * p;

        // Toxic glow transition: emerald green -> corrosive neon violet
        const mat = seg.mesh.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(p > 0.55 ? 0x9333ea : 0x22c55e);
        mat.emissiveIntensity = 0.75 + p * 0.7;

        // Emit dripping glowing droplets from the melting roof surface
        seg.meltSporeTimer = (seg.meltSporeTimer ?? 0) - dt;
        if (seg.meltSporeTimer <= 0) {
          seg.meltSporeTimer = 0.16 + Math.random() * 0.18;
          seg.mesh.getWorldPosition(_v1);
          _v1.y += seg.halfExtents.y * (1 - p);
          this.spawnParticles(
            _v1,
            1,
            Math.random() > 0.32 ? 0x4ade80 : 0xa855f7,
            2.6,
            1.05
          );
        }

        // Cascade downward to the next intact segment below once this floor is ~45% melted
        if (p >= 0.45) {
          let nextBelow: DestructibleSegment | null = null;
          let bestY = -Infinity;
          const curTop = seg.basePosition.y + seg.halfExtents.y;
          for (const candidate of b.segments) {
            if (candidate.destroyed || candidate.infected || candidate.id === seg.id) continue;
            const candTop = candidate.basePosition.y + candidate.halfExtents.y;
            if (candTop <= curTop + 0.05 && candTop > bestY) {
              bestY = candTop;
              nextBelow = candidate;
            }
          }
          if (!nextBelow) {
            // Fallback to any remaining uninfected segment in building
            for (const candidate of b.segments) {
              if (!candidate.destroyed && !candidate.infected && candidate.id !== seg.id) {
                nextBelow = candidate;
                break;
              }
            }
          }
          if (nextBelow) {
            this.infectSegment(nextBelow, 0.34 + Math.random() * 0.14);
          }
        }

        // Fully dissolved!
        if (p >= 1) {
          seg.hp = 0;
          seg.destroyed = true;
          seg.infected = false;
          seg.mesh.visible = false;
          seg.mesh.getWorldPosition(_v1);
          this.spawnParticles(_v1, 5, 0x22c55e, 5.2, 1.35);
          this.spawnParticles(_v1, 3, 0xa855f7, 4.0, 1.1);
          anyMeltedCompletely = true;
          buildingChanged = true;

          // Mild viral spread to one close neighboring building (< 6.8m)
          for (const neighbor of this.builtCity.buildings) {
            if (neighbor.destroyed || neighbor.id === b.id) continue;
            const dSq =
              (neighbor.center.x - b.center.x) ** 2 + (neighbor.center.z - b.center.z) ** 2;
            if (dSq < 6.8 * 6.8) {
              let nTop: DestructibleSegment | null = null;
              let nMaxY = -Infinity;
              for (const nSeg of neighbor.segments) {
                if (nSeg.destroyed || nSeg.infected) continue;
                const ty = nSeg.basePosition.y + nSeg.halfExtents.y;
                if (ty > nMaxY) {
                  nMaxY = ty;
                  nTop = nSeg;
                }
              }
              if (nTop) {
                this.infectSegment(nTop, 0.31 + Math.random() * 0.12);
                break;
              }
            }
          }
        }
      }

      if (buildingChanged) {
        this.statsDirty = true;
      }
    }

    if (anyMeltedCompletely) {
      this.checkLandmarkStatus();
      this.statsDirty = true;
    }
  }

  private updateFallingSegmentsAndSmoke(dt: number) {
    if (!this.builtCity) return;
    for (const seg of this.builtCity.segments) {
      if (seg.destroyed) continue;

      if (seg.falling) {
        seg.fallVelY -= 32 * dt;
        seg.mesh.position.y += seg.fallVelY * dt;
        seg.mesh.rotation.x += seg.fallTiltSpeed * dt * 0.22;
        seg.mesh.rotation.z += seg.fallTiltSpeed * dt * 0.18;

        if (seg.mesh.position.y <= seg.targetY) {
          seg.mesh.position.y = seg.targetY;
          seg.falling = false;
          seg.fallVelY = 0;
          seg.mesh.getWorldPosition(_v1);
          this.spawnParticles(_v1, 3, 0x64748b, 6, 1.5);
          this.spawnDebrisBurst(_v1, 3, seg.debrisColor, 7);
        }
      }

      // Emit dark smoke & embers from heavily damaged exposed segments
      if (seg.hp / seg.maxHp < 0.62) {
        seg.smokeTimer -= dt;
        if (seg.smokeTimer <= 0) {
          seg.smokeTimer = 0.28 + Math.random() * 0.35;
          seg.mesh.getWorldPosition(_v1);
          this.spawnParticles(_v1, 1, Math.random() > 0.72 ? 0xf97316 : 0x334155, 3.8, 1.15);
        }
      }
    }
  }

  private updateTraffic(dt: number) {
    if (!this.builtCity) return;
    const { trafficCars } = this.builtCity;
    if (trafficCars.length === 0) return;

    const isRiverCity = this.currentCity?.terrain === 'river';
    const nowSec = performance.now() * 0.001;

    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      const baseSpeed = car.baseSpeed ?? car.speed;

      if (car.flung) {
        car.braking = false;
        car.turnSignalDir = 0;
        car.respawnTimer -= dt;
        car.vel.y -= 28 * dt;
        car.pos.addScaledVector(car.vel, dt);
        car.rot.x += car.angVel.x * dt;
        car.rot.y += car.angVel.y * dt;
        car.rot.z += car.angVel.z * dt;
        if (car.pos.y < 0.24) {
          car.pos.y = 0.24;
          car.vel.y *= -0.3;
          car.vel.x *= 0.7;
          car.vel.z *= 0.7;
          car.angVel.multiplyScalar(0.6);
        }
        if (car.respawnTimer <= 0) {
          car.flung = false;
          car.vel.set(0, 0, 0);
          car.angVel.set(0, 0, 0);
          car.currentSpeed = baseSpeed * 0.4;
          if (car.roadPath && car.roadPath.length >= 2) {
            const idx = Math.min(car.roadPath.length - 2, car.roadSegIdx ?? 0);
            const [x1, z1] = car.roadPath[idx];
            const [x2, z2] = car.roadPath[idx + 1];
            const dir = car.roadDir ?? 1;
            car.pos.set((x1 + x2) * 0.5, 0.26, (z1 + z2) * 0.5);
            car.rot.set(0, Math.atan2(-(z2 - z1) * dir, (x2 - x1) * dir), 0);
          } else {
            const yaw =
              car.axis === 'x'
                ? car.dir === 1
                  ? 0
                  : Math.PI
                : car.dir === 1
                  ? -Math.PI / 2
                  : Math.PI / 2;
            car.rot.set(0, yaw, 0);
            if (car.axis === 'x') {
              car.pos.set((Math.random() - 0.5) * 100, 0.24, car.laneCenter + car.laneOffset);
            } else {
              car.pos.set(car.laneCenter + car.laneOffset, 0.24, (Math.random() - 0.5) * 100);
            }
          }
          car.prevYaw = car.rot.y;
        }
      } else {
        // Realistic deceleration / acceleration rhythm & intersection slowdown
        car.brakeTimer = (car.brakeTimer ?? 0) + dt;
        const nearIntersection =
          !car.roadPath &&
          ((car.axis === 'x' && Math.abs(car.pos.x % 24) < 3.2) ||
            (car.axis === 'z' && Math.abs(car.pos.z % 24) < 3.2));
        const periodicSlow = ((car.brakeTimer + i * 0.7) % 11) > 8.6;
        const shouldBrake = nearIntersection || periodicSlow;
        car.braking = shouldBrake;

        const targetSpd = shouldBrake ? baseSpeed * 0.28 : baseSpeed;
        const prevSpd = car.currentSpeed ?? baseSpeed;
        const curSpd = THREE.MathUtils.damp(prevSpd, targetSpd, shouldBrake ? 4.8 : 2.8, dt);
        car.currentSpeed = curSpd;
        const accelDelta = (curSpd - prevSpd) / Math.max(0.001, dt);
        // Pitch forward when braking (-Z), squat slightly back when accelerating (+Z)
        car.pitchAngle = THREE.MathUtils.clamp(accelDelta * 0.012, -0.055, 0.055);

        const prevYaw = car.prevYaw ?? car.rot.y;

        if (car.roadPath && car.roadPath.length >= 2) {
          let segIdx = car.roadSegIdx ?? 0;
          let dir = car.roadDir ?? 1;
          let prog = car.roadProgress ?? 0;
          const p1 = car.roadPath[segIdx];
          const p2 = car.roadPath[segIdx + 1];
          const dx = p2[0] - p1[0];
          const dz = p2[1] - p1[1];
          const len = Math.max(0.2, Math.hypot(dx, dz));
          prog += (dir * curSpd * dt) / len;

          if (prog > 1) {
            if (segIdx + 1 < car.roadPath.length - 1) {
              segIdx += 1;
              prog = 0;
            } else {
              dir = -1;
              prog = 1;
            }
          } else if (prog < 0) {
            if (segIdx > 0) {
              segIdx -= 1;
              prog = 1;
            } else {
              dir = 1;
              prog = 0;
            }
          }

          car.roadSegIdx = segIdx;
          car.roadDir = dir;
          car.roadProgress = prog;

          const cur1 = car.roadPath[segIdx];
          const cur2 = car.roadPath[segIdx + 1];
          const cdx = cur2[0] - cur1[0];
          const cdz = cur2[1] - cur1[1];
          const clen = Math.max(0.05, Math.hypot(cdx, cdz));
          const nx = (-cdz / clen) * car.laneOffset;
          const nz = (cdx / clen) * car.laneOffset;

          car.pos.set(cur1[0] + cdx * prog + nx, 0.26, cur1[1] + cdz * prog + nz);
          const nextYaw = Math.atan2(-cdz * dir, cdx * dir);
          car.rot.set(0, nextYaw, 0);
        } else {
          if (car.axis === 'x') {
            car.pos.x += car.dir * curSpd * dt;
            if (car.pos.x > 57) car.pos.x = -57;
            if (car.pos.x < -57) car.pos.x = 57;
            car.pos.y = 0.24;
          } else {
            car.pos.z += car.dir * curSpd * dt;
            if (car.pos.z > 57) car.pos.z = -57;
            if (car.pos.z < -57) car.pos.z = 57;

            // Smoothly drive over the x=0 Han/Expo bridge instead of driving through water!
            if (isRiverCity && Math.abs(car.pos.z) < 28) {
              if (car.laneCenter === 0) {
                const distFromBank = Math.max(0, 27 - Math.abs(car.pos.z));
                car.pos.y = Math.min(3.92, 0.24 + (distFromBank / 9) * 3.68);
              } else if (Math.abs(car.pos.z) < 9.5) {
                car.pos.z = car.dir > 0 ? 9.6 : -9.6;
                car.pos.y = 0.24;
              }
            } else {
              car.pos.y = 0.24;
            }
          }
        }

        // Steering front wheels + body corner roll + turn indicators
        let yawDiff = car.rot.y - prevYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        const yawRate = yawDiff / Math.max(0.001, dt);
        car.steerAngle = THREE.MathUtils.damp(
          car.steerAngle ?? 0,
          THREE.MathUtils.clamp(yawRate * 0.18, -0.42, 0.42),
          10,
          dt
        );
        car.rollAngle = THREE.MathUtils.clamp(-yawRate * 0.03, -0.08, 0.08);
        car.turnSignalDir = Math.abs(yawRate) > 0.35 ? (yawRate > 0 ? 1 : -1) : 0;
        car.prevYaw = car.rot.y;
      }

      updateVehicleVisuals(car, dt, this.isNight, nowSec);
    }
  }

  private updateDebris(dt: number) {
    let anyUpdated = false;
    for (let i = 0; i < this.MAX_DEBRIS; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      anyUpdated = true;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.debrisInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      d.vel.y -= 28 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.rot.x += d.angVel.x * dt;
      d.rot.y += d.angVel.y * dt;
      d.rot.z += d.angVel.z * dt;

      const floorY = d.scale.y * 0.4;
      if (d.pos.y < floorY) {
        d.pos.y = floorY;
        d.vel.y *= -0.35;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
        d.angVel.multiplyScalar(0.68);
      }

      const fade = d.life > d.maxLife * 0.7 ? 1 - (d.life - d.maxLife * 0.7) / (d.maxLife * 0.3) : 1;
      _dummy.position.copy(d.pos);
      _dummy.rotation.copy(d.rot);
      _dummy.scale.copy(d.scale).multiplyScalar(fade);
      _dummy.updateMatrix();
      this.debrisInstanced.setMatrixAt(i, _dummy.matrix);
      this.debrisInstanced.setColorAt(i, _color.setHex(d.color));
    }

    if (anyUpdated) {
      this.debrisInstanced.instanceMatrix.needsUpdate = true;
      if (this.debrisInstanced.instanceColor) this.debrisInstanced.instanceColor.needsUpdate = true;
    }
  }

  private updateParticles(dt: number) {
    let anyUpdated = false;
    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      anyUpdated = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.96);
      const t = p.life / p.maxLife;
      const curScale = p.scale * (1 + p.growRate * t) * (1 - Math.pow(t, 2));

      _dummy.position.copy(p.pos);
      _dummy.rotation.set(t * 2, t * 3, 0);
      _dummy.scale.setScalar(Math.max(0.01, curScale));
      _dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(i, _dummy.matrix);
      this.particleInstanced.setColorAt(i, _color.setHex(p.color));
    }

    if (anyUpdated) {
      this.particleInstanced.instanceMatrix.needsUpdate = true;
      if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
    }
  }

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
  };

  public dispose() {
    this.disposed = true;
    this.loadAbortController?.abort();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('blur', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('contextmenu', this.onContextMenu);

    this.clearCurrentCity();
    this.debrisInstanced.geometry.dispose();
    (this.debrisInstanced.material as THREE.Material).dispose();
    this.particleInstanced.geometry.dispose();
    (this.particleInstanced.material as THREE.Material).dispose();
    this.rubbleInstanced.geometry.dispose();
    (this.rubbleInstanced.material as THREE.Material).dispose();
    this.composer?.dispose();
    this.controls.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
