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
  CreatureBattleHudState,
  CreatureId,
  EternatusForm,
  FpsWeaponId,
  GraphicsQuality,
  GtaBackroomsHudState,
  InteractionMode,
  KoreaCitySpec,
  PlayMode,
  WeaponId,
  WeaponSpec,
} from '../types/city';
import { WEAPON_MAP, WEAPONS } from '../data/weapons';
import { DEFAULT_FPS_HOTBAR_IDS } from '../data/fpsWeapons';
import { createCityMaterialLibrary, CityMaterialLibrary } from './materials';
import { buildCityScene, BuiltCityResult } from './cityBuilder';
import { buildRealCityScene } from './realCityBuilder';
import { loadRealWorldCityGeo, RealWorldGeoData } from './realWorldLoader';
import { soundEngine } from './sound';
import { DestructibleBuilding, DestructibleSegment, TrafficCar } from './types';
import { CityCreatureManager } from './creatures';
import { updateVehicleVisuals } from './vehicles';
import { BackroomsSession, createBackroomsSession } from './backrooms';
import { buildFpsWeaponModels } from './fpsWeaponModels';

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
  kind: 'missile' | 'meteor' | 'nuke_bomb' | 'carpet' | 'lava' | 'submunition' | 'rpg_rocket' | 'grenade_40mm';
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

interface TsunamiWaveEntity {
  group: THREE.Group;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  age: number;
  duration: number;
  damageTimer: number;
}

interface AcidCloudEntity {
  group: THREE.Group;
  pos: THREE.Vector3;
  radius: number;
  age: number;
  duration: number;
  tickTimer: number;
}

interface HyperDrillEntity {
  group: THREE.Group;
  cone: THREE.Mesh;
  pos: THREE.Vector3;
  age: number;
  duration: number;
  hitDone: boolean;
}

interface NapalmPoolEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  radius: number;
  age: number;
  duration: number;
  burnTimer: number;
}

export interface EngineCallbacks {
  onStatsChange: (stats: CityDestructionStats) => void;
  onLandmarkDestroyed: (landmarkName: string) => void;
  onWebGLContextError?: (msg: string) => void;
  onRealWorldStatus?: (status: { loading: boolean; message: string | null }) => void;
  onPlayModeChange?: (state: GtaBackroomsHudState) => void;
  onCreatureBattleChange?: (battle: CreatureBattleHudState) => void;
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
  private skyDome!: THREE.Mesh;
  private skyDomeMat!: THREE.MeshBasicMaterial;
  private daySkyTex!: THREE.CanvasTexture;
  private nightSkyTex!: THREE.CanvasTexture;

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
  private reflectionIntensity = 0.75;
  private graphicsQuality: GraphicsQuality = 'high';
  private bloomEnabled = true;
  private uiPaused = false;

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
  private tsunamis: TsunamiWaveEntity[] = [];
  private acidClouds: AcidCloudEntity[] = [];
  private hyperDrills: HyperDrillEntity[] = [];
  private napalmPools: NapalmPoolEntity[] = [];
  private transientFx: TransientFxEntity[] = [];
  private delayedStrikes: DelayedStrikeEntity[] = [];
  private craters: THREE.Mesh[] = [];
  private fissures: THREE.Mesh[] = [];
  private fxGroup = new THREE.Group();

  private frameId = 0;
  private disposed = false;
  private statsDirty = false;
  private lastStatsEmit = 0;

  // 1st-Person GTA & Backrooms Survival state
  private playMode: PlayMode = 'destruction';
  private fpsPos = new THREE.Vector3(2.4, 0, 12);
  private fpsVelY = 0;
  private fpsOnGround = true;
  private fpsYaw = 0;
  private fpsPitch = 0;
  private fpsStamina = 100;
  private fpsWalkClock = 0;
  private fpsGraceTimer = 0;
  private fpsKeys: Record<string, boolean> = {};
  private joystickVec = new THREE.Vector2(0, 0);
  private virtualSprint = false;
  private fpsDragLooking = false;
  private fpsDragButton = -1;
  private fpsLastPointer = new THREE.Vector2();
  private gtaHits = 0;
  private lastGunShotMs = 0;
  private gunRecoilTimer = 0;
  private muzzleFlashTimer = 0;
  private punchAnimTimer = 0;
  private fpsIdleClock = 0;
  private fpsStrafeTilt = 0;
  private fpsCurrentFov = 68;
  private fpsAiming = false;
  private fpsScopeZoom: 4 | 8 = 4;
  private fpsAimBlend = 0;
  private fpsRangeMeters: number | null = null;
  private fpsRangeClock = 0;

  private fpsViewModelGroup!: THREE.Group;
  private fpsGunPivot!: THREE.Group;
  private fpsSlideMesh!: THREE.Mesh;
  private fpsWeapon: FpsWeaponId = 'pistol';
  private fpsHotbarWeapons: FpsWeaponId[] = [...DEFAULT_FPS_HOTBAR_IDS];
  private fpsInventoryOpen = false;
  private fpsWeaponMeshes!: Record<FpsWeaponId, THREE.Group>;
  private fpsMinigunBarrels!: THREE.Group;
  private fpsMinigunSpin = 0;
  private fpsMinigunSpeed = 0;
  private fpsShotgunPump!: THREE.Mesh;
  private fpsShotgunPumpAnim = 0;
  private fpsRpgWarhead!: THREE.Group;
  private fpsGrenadeDrum!: THREE.Group;
  private fpsGrenadeDrumAngle = 0;
  private fpsFlamePilot!: THREE.Mesh;
  private fpsWeaponDispose: (() => void) | null = null;
  private fpsFistPivot!: THREE.Group;
  private fpsMuzzleFlash!: THREE.Group;
  private fpsMuzzleLight!: THREE.PointLight;
  private cityWipedOut = false;
  private lastBattleEmitMs = 0;
  private lastBattleActive = false;
  private lastBattleWinner: CreatureId | null = null;
  private lastBattleFighterCount = 0;
  private lastBattleHpSum = -1;

  private backroomsSession: BackroomsSession | null = null;
  private backroomsFlashlight!: THREE.SpotLight;
  private backroomsFlashTarget!: THREE.Object3D;
  private backroomsSurvivedSec = 0;
  private backroomsMonsterDist = 99;
  private backroomsDeathTimer = 0;
  private crashFlashTimer = 0;
  private lastHudEmitMs = 0;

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
    this.renderer.toneMappingExposure = 0.94;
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
    this.scene.background = new THREE.Color('#9fc3e4');
    this.scene.fog = new THREE.FogExp2('#9fc3e4', 0.0022);
    this.scene.environmentIntensity = 0.44;

    // Mandatory studio environment map via RoomEnvironment (scaled down to prevent harsh specular glare)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 520);
    this.camera.position.set(56, 44, 64);
    this.scene.add(this.camera);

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
    this.setupSkyDome();
    this.setupPools();
    this.setupFpsViewModel();

    // Reticle & Laser Beam visuals
    this.reticleMesh = this.createReticle();
    this.scene.add(this.reticleMesh);
    this.laserBeamGroup = this.createLaserBeam();
    this.laserBeamGroup.visible = false;
    this.laserRing.visible = false;
    this.scene.add(this.laserBeamGroup, this.laserRing);
    this.scene.add(this.fxGroup);

    // GPU Post-Processing Bloom pipeline (subtly calibrated to eliminate eye strain / blinding glare)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.16,
        0.34,
        0.95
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

  private setupFpsViewModel() {
    this.fpsViewModelGroup = new THREE.Group();
    this.fpsViewModelGroup.visible = false;
    this.camera.add(this.fpsViewModelGroup);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b193, roughness: 0.68, metalness: 0.04 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.85, metalness: 0.08 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82, metalness: 0.08 });
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.05 });
    const watchMetalMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.24, metalness: 0.88 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.88, metalness: 0.12 });

    // Dedicated close-range viewmodel fill/rim light so brushed gunmetal bevels catch crisp reflections
    const vmKeyLight = new THREE.PointLight(0xe2e8f0, 1.15, 1.6, 1.8);
    vmKeyLight.position.set(0.32, 0.22, -0.15);
    this.fpsViewModelGroup.add(vmKeyLight);

    // Right-hand tactical weapon pivot holding 12 high-craft FPS firearms
    this.fpsGunPivot = new THREE.Group();
    this.fpsGunPivot.position.set(0.21, -0.17, -0.34);
    this.fpsViewModelGroup.add(this.fpsGunPivot);

    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.22, 10), sleeveMat);
    rForearm.rotation.set(Math.PI * 0.5 + 0.22, 0, 0.06);
    rForearm.position.set(0.025, -0.055, 0.145);
    this.fpsGunPivot.add(rForearm);

    const rCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.032, 10), cuffMat);
    rCuff.rotation.set(Math.PI * 0.5 + 0.22, 0, 0.06);
    rCuff.position.set(0.012, -0.042, 0.058);
    this.fpsGunPivot.add(rCuff);

    const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.058, 0.066), gloveMat);
    rPalm.position.set(0, -0.032, 0.016);
    this.fpsGunPivot.add(rPalm);

    const rThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.032, 4, 6), gloveMat);
    rThumb.rotation.set(Math.PI * 0.42, 0, 0.35);
    rThumb.position.set(-0.022, -0.002, 0.002);
    this.fpsGunPivot.add(rThumb);

    const weaponRig = buildFpsWeaponModels();
    this.fpsWeaponMeshes = weaponRig.meshes;
    this.fpsSlideMesh = weaponRig.slideMesh;
    this.fpsMinigunBarrels = weaponRig.minigunBarrels;
    this.fpsShotgunPump = weaponRig.shotgunPump;
    this.fpsRpgWarhead = weaponRig.rpgWarhead;
    this.fpsGrenadeDrum = weaponRig.grenadeDrum;
    this.fpsFlamePilot = weaponRig.flamePilot;
    this.fpsWeaponDispose = weaponRig.dispose;

    (Object.values(this.fpsWeaponMeshes) as THREE.Group[]).forEach((meshGroup) => {
      this.fpsGunPivot.add(meshGroup);
    });

    // Multi-fin 3D star muzzle flash + momentary barrel light
    this.fpsMuzzleFlash = new THREE.Group();
    this.fpsMuzzleFlash.position.set(0, 0.042, -0.175);
    const flashCoreMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.96 });
    const flashFinMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const flashCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), flashCoreMat);
    this.fpsMuzzleFlash.add(flashCore);
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.095, 4), flashFinMat);
      fin.rotation.z = (f * Math.PI) / 2 + Math.PI / 4;
      fin.position.set(Math.cos(fin.rotation.z) * 0.024, Math.sin(fin.rotation.z) * 0.024, -0.01);
      this.fpsMuzzleFlash.add(fin);
    }
    this.fpsMuzzleFlash.visible = false;
    this.fpsGunPivot.add(this.fpsMuzzleFlash);

    this.fpsMuzzleLight = new THREE.PointLight(0xffcf6e, 0, 12, 1.8);
    this.fpsMuzzleLight.position.set(0, 0.05, -0.22);
    this.fpsGunPivot.add(this.fpsMuzzleLight);

    // Left-hand sculpted fist rig (sleeve + wristwatch + knuckles + thumb)
    this.fpsFistPivot = new THREE.Group();
    this.fpsFistPivot.position.set(-0.22, -0.22, -0.29);
    this.fpsViewModelGroup.add(this.fpsFistPivot);

    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.046, 0.22, 10), sleeveMat);
    lForearm.rotation.set(Math.PI * 0.5 + 0.26, 0, -0.12);
    lForearm.position.set(-0.022, -0.052, 0.13);
    this.fpsFistPivot.add(lForearm);

    const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), cuffMat);
    lCuff.rotation.set(Math.PI * 0.5 + 0.26, 0, -0.12);
    lCuff.position.set(-0.01, -0.032, 0.048);
    this.fpsFistPivot.add(lCuff);

    const watchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 12), gripMat);
    watchBand.rotation.set(Math.PI * 0.5 + 0.26, 0, -0.12);
    watchBand.position.set(-0.005, -0.022, 0.034);
    this.fpsFistPivot.add(watchBand);

    const watchFace = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.008, 12), watchMetalMat);
    watchFace.position.set(-0.006, 0.008, 0.036);
    this.fpsFistPivot.add(watchFace);

    const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.064, 0.076), skinMat);
    lPalm.position.set(0, -0.004, -0.008);
    this.fpsFistPivot.add(lPalm);

    // 4 sculpted knuckles across the fist front
    const knuckleGeo = new THREE.SphereGeometry(0.013, 8, 6);
    [-0.025, -0.008, 0.009, 0.025].forEach((kx, idx) => {
      const knuckle = new THREE.Mesh(knuckleGeo, skinMat);
      knuckle.position.set(kx, 0.016 - Math.abs(idx - 1.5) * 0.003, -0.044);
      this.fpsFistPivot.add(knuckle);
    });

    const lThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.032, 4, 6), skinMat);
    lThumb.rotation.set(0.2, 0, Math.PI * 0.42);
    lThumb.position.set(0.018, -0.014, -0.04);
    this.fpsFistPivot.add(lThumb);

    // Backrooms tactical flashlight mounted on camera
    this.backroomsFlashlight = new THREE.SpotLight(0xfff7cc, 0, 32, Math.PI * 0.23, 0.55, 1.25);
    this.backroomsFlashlight.position.set(0.13, -0.06, -0.08);
    this.backroomsFlashTarget = new THREE.Object3D();
    this.backroomsFlashTarget.position.set(0, -0.02, -8);
    this.camera.add(this.backroomsFlashlight, this.backroomsFlashTarget);
    this.backroomsFlashlight.target = this.backroomsFlashTarget;
    this.backroomsFlashlight.visible = false;
  }

  private setupLighting() {
    this.keyLight = new THREE.DirectionalLight('#fff4e4', 1.55);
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

    this.hemiLight = new THREE.HemisphereLight('#b5d8ff', '#3a342e', 0.78);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#93c5fd', 0.42);
    this.rimLight.position.set(-60, 38, -54);
    this.scene.add(this.rimLight);

    this.flashLight = new THREE.PointLight('#ff9d42', 0, 115, 1.6);
    this.scene.add(this.flashLight);
  }

  private setupSkyDome() {
    const buildSkyTex = (night: boolean): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      if (night) {
        g.addColorStop(0.0, '#040916');
        g.addColorStop(0.32, '#0a162b');
        g.addColorStop(0.52, '#132642');
        g.addColorStop(0.65, '#0b1424');
        g.addColorStop(1.0, '#060a14');
      } else {
        g.addColorStop(0.0, '#2c66a8');
        g.addColorStop(0.28, '#5390cd');
        g.addColorStop(0.49, '#9fc3e4');
        g.addColorStop(0.6, '#b7d2eb');
        g.addColorStop(1.0, '#6a87a3');
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 512);

      if (night) {
        // Twinkling starry field across upper sky
        let s = 4219;
        const rnd = () => {
          s = (s * 16807) % 2147483647;
          return (s - 1) / 2147483646;
        };
        for (let i = 0; i < 420; i++) {
          const sx = rnd() * 1024;
          const sy = rnd() * 245;
          const r = rnd() > 0.9 ? 1.5 : rnd() > 0.6 ? 1.0 : 0.65;
          const alpha = 0.35 + rnd() * 0.65;
          ctx.fillStyle = rnd() > 0.85 ? `rgba(191,219,254,${alpha})` : `rgba(255,255,255,${alpha})`;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle glowing crescent/full moon disc
        const mx = 740;
        const my = 128;
        const moonGlow = ctx.createRadialGradient(mx, my, 4, mx, my, 52);
        moonGlow.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
        moonGlow.addColorStop(0.22, 'rgba(254, 243, 199, 0.65)');
        moonGlow.addColorStop(0.55, 'rgba(147, 197, 253, 0.16)');
        moonGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = moonGlow;
        ctx.beginPath();
        ctx.arc(mx, my, 52, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Soft painterly daytime cirrus clouds
        let s = 8911;
        const rnd = () => {
          s = (s * 16807) % 2147483647;
          return (s - 1) / 2147483646;
        };
        for (let i = 0; i < 55; i++) {
          const cx = rnd() * 1024;
          const cy = 75 + rnd() * 155;
          const rx = 38 + rnd() * 95;
          const ry = 8 + rnd() * 16;
          const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
          cg.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
          cg.addColorStop(0.6, 'rgba(241, 245, 249, 0.1)');
          cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(1, ry / rx);
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    this.daySkyTex = buildSkyTex(false);
    this.nightSkyTex = buildSkyTex(true);
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      map: this.daySkyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 20), this.skyDomeMat);
    this.scene.add(this.skyDome);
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
    this.cityWipedOut = false;
    this.lastBattleActive = false;
    this.lastBattleWinner = null;
    this.callbacks.onCreatureBattleChange?.(this.creatureManager.getBattleHudState());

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
      if (this.cityWipedOut && this.creatureManager.getActiveSummonedCount() >= 2) {
        this.creatureManager.setBattleMode(true);
      }
      this.emitBattleState(true);
      const pose = this.creatureManager.getCreaturePose('eternatus');
      soundEngine.playCreatureRoar('eternatus', form);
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
    this.emitBattleState(true);
  }

  public toggleCreatureSummon(id: CreatureId): boolean {
    const next = !this.summonedCreatures[id];
    this.summonedCreatures[id] = next;
    this.creatureManager?.setSummoned(id, next);
    if (this.creatureManager) {
      if (this.cityWipedOut && this.creatureManager.getActiveSummonedCount() >= 2) {
        this.creatureManager.setBattleMode(true);
      }
      this.emitBattleState(true);
    }

    if (next && this.creatureManager) {
      const pose = this.creatureManager.getCreaturePose(id);
      soundEngine.playCreatureRoar(id, id === 'eternatus' ? this.eternatusForm : undefined);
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
    this.creatureManager?.resetBattle();
    this.emitBattleState(true);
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

  public applyVisualSettings(settings: {
    reflectionIntensity: number;
    graphicsQuality: GraphicsQuality;
  }) {
    this.reflectionIntensity = Math.max(0, Math.min(1.5, settings.reflectionIntensity));
    this.graphicsQuality = settings.graphicsQuality;
    this.bloomEnabled = settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    const maxRatio =
      settings.graphicsQuality === 'high'
        ? 2
        : settings.graphicsQuality === 'medium'
          ? 1.25
          : 0.85;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxRatio)
    );
    this.onResize();
    this.applyAtmosphere();
  }

  public setUiPaused(paused: boolean) {
    this.uiPaused = paused;
    this.controls.enabled = !paused && this.playMode === 'destruction';
    if (paused) {
      this.isPointerDown = false;
      this.isLaserFiring = false;
      this.laserBeamGroup.visible = false;
      this.laserRing.visible = false;
      soundEngine.stopLaserBeamSound();
      for (const k of Object.keys(this.fpsKeys)) {
        this.fpsKeys[k] = false;
      }
    }
  }

  private applyAtmosphere() {
    if (this.playMode === 'backrooms' || this.playMode === 'backrooms_dead') return;
    const bgHex = this.isNight ? '#0a1426' : '#9fc3e4';
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, this.isNight ? 0.0028 : 0.0021);
    if (this.skyDomeMat) {
      this.skyDomeMat.map = this.isNight ? this.nightSkyTex : this.daySkyTex;
      this.skyDomeMat.needsUpdate = true;
    }
    if (this.skyDome) {
      this.skyDome.visible = this.playMode === 'destruction' || this.playMode === 'fps';
    }

    const refl = this.reflectionIntensity;
    if (this.isNight) {
      this.keyLight.color.set('#b8d4ff');
      this.keyLight.intensity = 0.88 + refl * 0.14;
      this.hemiLight.color.set('#2c4770');
      this.hemiLight.groundColor.set('#0f141e');
      this.hemiLight.intensity = 0.56;
      this.rimLight.color.set('#60a5fa');
      this.rimLight.intensity = 0.42 + refl * 0.22;
      this.scene.environmentIntensity = 0.42 * refl;
      this.renderer.toneMappingExposure = 0.9 + refl * 0.08;
      if (this.bloomPass) this.bloomPass.strength = 0.28 * refl;
    } else {
      this.keyLight.color.set('#fff4e4');
      this.keyLight.intensity = 1.42 + refl * 0.24;
      this.hemiLight.color.set('#bce0ff');
      this.hemiLight.groundColor.set('#3f3932');
      this.hemiLight.intensity = 0.78;
      this.rimLight.color.set('#93c5fd');
      this.rimLight.intensity = 0.34 + refl * 0.18;
      this.scene.environmentIntensity = 0.52 * refl;
      this.renderer.toneMappingExposure = 0.9 + refl * 0.08;
      if (this.bloomPass) this.bloomPass.strength = 0.2 * refl;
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
    this.tsunamis.forEach((t) => this.fxGroup.remove(t.group));
    this.tsunamis = [];
    this.acidClouds.forEach((c) => this.fxGroup.remove(c.group));
    this.acidClouds = [];
    this.hyperDrills.forEach((d) => this.fxGroup.remove(d.group));
    this.hyperDrills = [];
    this.napalmPools.forEach((p) => {
      this.fxGroup.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    });
    this.napalmPools = [];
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
    window.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('blur', this.onPointerUp);
    canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('contextmenu', this.onContextMenu);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (
      this.uiPaused ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    this.fpsKeys[e.code] = true;
    if (this.playMode === 'fps') {
      if (this.fpsInventoryOpen) return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.fpsJump();
      } else if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'KeyV') {
        this.fpsPunch();
      } else if (e.code === 'KeyQ' || e.code === 'KeyC') {
        this.fpsToggleAim();
      } else if (e.code === 'KeyZ') {
        this.fpsCycleScopeZoom();
      } else if (e.code === 'KeyG' || e.code === 'Enter') {
        this.fpsFireGun();
      } else if (
        e.code === 'Digit1' ||
        e.code === 'Digit2' ||
        e.code === 'Digit3' ||
        e.code === 'Digit4' ||
        e.code === 'Digit5' ||
        e.code === 'Digit6'
      ) {
        const slotIdx = Number(e.code.replace('Digit', '')) - 1;
        const weapon = this.fpsHotbarWeapons[slotIdx];
        if (weapon) this.fpsSelectWeapon(weapon);
      } else if (e.code === 'Escape') {
        this.exitFpsMode();
      }
    } else if (this.playMode === 'backrooms') {
      if (e.code === 'Space') {
        e.preventDefault();
        this.fpsJump();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.fpsKeys[e.code] = false;
  };

  private onCanvasWheel = (e: WheelEvent) => {
    if (this.uiPaused || this.playMode !== 'fps' || this.fpsInventoryOpen || !this.isSniperClassWeapon()) {
      return;
    }
    e.preventDefault();
    if (e.deltaY < 0) {
      if (!this.fpsAiming) {
        this.fpsAiming = true;
        this.fpsScopeZoom = 4;
        soundEngine.playGtaScopeToggle(true);
        this.emitHudState(true);
      } else if (this.fpsScopeZoom === 4) {
        this.fpsScopeZoom = 8;
        soundEngine.playGtaScopeToggle(true);
        this.emitHudState(true);
      }
    } else if (e.deltaY > 0 && this.fpsAiming) {
      if (this.fpsScopeZoom === 8) {
        this.fpsScopeZoom = 4;
        soundEngine.playGtaScopeToggle(false);
        this.emitHudState(true);
      } else {
        this.fpsAiming = false;
        this.fpsRangeMeters = null;
        soundEngine.playGtaScopeToggle(false);
        this.emitHudState(true);
      }
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.playMode !== 'destruction' || e.target === this.renderer.domElement) {
      e.preventDefault();
    }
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
    const envHit = hits.length > 0 ? hits[0] : null;
    const maxCreatureDist = envHit ? envHit.distance : 280;
    const creatureHit = this.creatureManager?.intersectCreatureRay(
      this.raycaster.ray.origin,
      this.raycaster.ray.direction,
      maxCreatureDist
    );
    if (creatureHit) {
      return creatureHit.point;
    }
    if (envHit) {
      return envHit.point;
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
    if (this.uiPaused) {
      this.reticleMesh.visible = false;
      return;
    }
    if (this.playMode === 'fps' || this.playMode === 'backrooms') {
      const zoomSensScale =
        this.playMode === 'fps'
          ? THREE.MathUtils.clamp(this.fpsCurrentFov / 68, 0.14, 1.0)
          : 1.0;
      if (document.pointerLockElement === this.renderer.domElement) {
        this.fpsYaw -= e.movementX * 0.0028 * zoomSensScale;
        this.fpsPitch = THREE.MathUtils.clamp(
          this.fpsPitch - e.movementY * 0.0024 * zoomSensScale,
          -Math.PI * 0.44,
          Math.PI * 0.44
        );
      } else if (this.fpsDragLooking) {
        const dx = e.clientX - this.fpsLastPointer.x;
        const dy = e.clientY - this.fpsLastPointer.y;
        this.fpsLastPointer.set(e.clientX, e.clientY);
        const sens = (this.fpsDragButton === 2 ? 0.0058 : 0.0052) * zoomSensScale;
        this.fpsYaw -= dx * sens;
        this.fpsPitch = THREE.MathUtils.clamp(
          this.fpsPitch - dy * (sens * 0.85),
          -Math.PI * 0.44,
          Math.PI * 0.44
        );
      }
      return;
    }

    if (this.playMode !== 'destruction' || this.interactionMode !== 'attack') return;
    if (e.target !== this.renderer.domElement) {
      this.hasHoverPoint = false;
      this.reticleMesh.visible = false;
      return;
    }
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
    if (this.uiPaused) return;
    if (this.playMode === 'fps' || this.playMode === 'backrooms') {
      // Support right-click (2), left-click (0), or touch drag for camera look
      if (e.button === 2 || e.button === 0 || e.pointerType !== 'mouse') {
        this.fpsDragLooking = true;
        this.fpsDragButton = e.button;
        this.fpsLastPointer.set(e.clientX, e.clientY);
        this.pointerDownPos.set(e.clientX, e.clientY);
        if (e.button === 2) {
          this.renderer.domElement.style.cursor = 'grabbing';
        }
      }
      return;
    }
    if (this.playMode !== 'destruction' || this.interactionMode !== 'attack' || e.button !== 0) return;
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

  private onPointerUp = (e?: PointerEvent | FocusEvent) => {
    if (
      this.fpsDragLooking &&
      this.playMode === 'fps' &&
      !this.fpsInventoryOpen &&
      e &&
      'clientX' in e &&
      e.target === this.renderer.domElement
    ) {
      const movedDist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (movedDist < 6) {
        if (this.fpsDragButton === 0 && e.button === 0) {
          this.fpsFireGun();
        } else if (this.fpsDragButton === 2 && e.button === 2) {
          this.fpsToggleAim();
        }
      }
    }
    if (this.fpsDragLooking && (this.playMode === 'fps' || this.playMode === 'backrooms')) {
      this.renderer.domElement.style.cursor = 'crosshair';
    }
    this.fpsDragLooking = false;
    this.fpsDragButton = -1;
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

  public fireWeaponAt(target: THREE.Vector3, overrideWeapon?: WeaponId) {
    const spec = WEAPON_MAP[overrideWeapon ?? this.activeWeapon];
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
    } else if (spec.id === 'orbital_cannon') {
      this.fireOrbitalCannon(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'tsunami') {
      this.spawnTsunami(target);
    } else if (spec.id === 'acid_rain') {
      this.spawnAcidRain(target, spec.blastRadius);
    } else if (spec.id === 'hyper_drill') {
      this.spawnHyperDrill(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'plasma_nova') {
      this.firePlasmaNova(target, spec.blastRadius, spec.damage, spec.impulse);
    } else if (spec.id === 'napalm_strike') {
      this.fireNapalmStrike(target, spec.damage, spec.impulse);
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
    if (kind === 'grenade_40mm') {
      const gShell = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.32, metalness: 0.72 })
      );
      const gGlow = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.45 })
      );
      group.add(gShell, gGlow);
    } else if (kind === 'rpg_rocket') {
      const rBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.13, 0.9, 8),
        new THREE.MeshStandardMaterial({ color: 0x3f5236, roughness: 0.55, metalness: 0.45 })
      );
      rBody.rotation.x = Math.PI / 2;
      const rTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.42, 10),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.6 })
      );
      rTip.rotation.x = Math.PI / 2;
      rTip.position.z = 0.62;
      const rFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.15, 0.65, 8),
        new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.92 })
      );
      rFlame.rotation.x = -Math.PI / 2;
      rFlame.position.z = -0.68;
      group.add(rBody, rTip, rFlame);
    } else if (kind === 'missile' || kind === 'carpet' || kind === 'submunition') {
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
      kind === 'missile' || kind === 'rpg_rocket'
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
      opacity: 0.72,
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

    // Infect nearby sidewalk pedestrians into shambling green zombies!
    const newlyInfected = this.builtCity.pedestrianSystem?.infectNear(center, radius * 1.28, (pos) => {
      this.spawnParticles(pos, 5, 0x4ade80, 4.5, 0.9);
    }) ?? 0;
    if (newlyInfected > 0) {
      soundEngine.playZombieInfect();
      this.emitHudState(true);
    }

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

  private fireOrbitalCannon(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 2.2, 110, 16),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.88, depthWrite: false })
    );
    core.position.y = 55;
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 5.2, 110, 18),
      new THREE.MeshBasicMaterial({ color: '#0284c7', transparent: true, opacity: 0.42, depthWrite: false })
    );
    outer.position.y = 55;
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.5, 0.45, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.78 })
    );
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = 14;
    group.add(core, outer, haloRing);
    group.position.set(target.x, 0, target.z);
    this.fxGroup.add(group);
    this.transientFx.push({ obj: group, age: 0, duration: 0.85, kind: 'pillar' });

    this.spawnFlashCore(target, 8.8, '#bae6fd', 0.28);
    this.spawnShockwave(target, radius * 1.25, '#38bdf8', 0.72);
    this.spawnShockwave(new THREE.Vector3(target.x, 0.35, target.z), radius * 0.7, '#e0f2fe', 0.5);
    this.spawnParticles(target, 32, 0x38bdf8, 20, 2.4);
    this.addScorchCrater(new THREE.Vector3(target.x, 0, target.z), 12);
    this.applyExplosionDamage(target, radius, damage, impulse, '#38bdf8', true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
  }

  private spawnTsunami(target: THREE.Vector3) {
    const group = new THREE.Group();
    const camFwd = _v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    camFwd.y = 0;
    if (camFwd.lengthSq() < 0.01) camFwd.set(0, 0, -1);
    camFwd.normalize();

    const startPos = new THREE.Vector3(
      THREE.MathUtils.clamp(target.x - camFwd.x * 24, -56, 56),
      0,
      THREE.MathUtils.clamp(target.z - camFwd.z * 24, -56, 56)
    );

    const wallMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      emissive: '#0369a1',
      emissiveIntensity: 0.25,
      roughness: 0.35,
      transparent: true,
      opacity: 0.82,
    });
    const crestMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.85,
    });

    const waveBody = new THREE.Mesh(new THREE.BoxGeometry(34, 13, 6.2), wallMat);
    waveBody.position.y = 6.2;
    const waveSlope = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 6.5, 34, 12, 1, false, 0, Math.PI), wallMat);
    waveSlope.rotation.z = Math.PI / 2;
    waveSlope.position.set(0, 11.2, 2.2);
    const foam = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.6, 34.4, 10), crestMat);
    foam.rotation.z = Math.PI / 2;
    foam.position.set(0, 14.2, 3.6);
    group.add(waveBody, waveSlope, foam);

    group.position.copy(startPos);
    group.lookAt(startPos.x + camFwd.x * 10, 0, startPos.z + camFwd.z * 10);
    this.fxGroup.add(group);

    this.tsunamis.push({
      group,
      pos: startPos,
      dir: camFwd.clone(),
      age: 0,
      duration: 4.2,
      damageTimer: 0,
    });
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.4);
  }

  private spawnAcidRain(target: THREE.Vector3, radius: number) {
    const group = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#365314',
      emissive: '#4d7c0f',
      emissiveIntensity: 0.55,
      roughness: 0.92,
      transparent: true,
      opacity: 0.84,
    });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(radius * (i === 0 ? 0.42 : 0.34), 1),
        cloudMat
      );
      puff.scale.set(1.25, 0.48, 1.25);
      puff.position.set(
        i === 0 ? 0 : Math.cos(ang) * radius * 0.42,
        i === 0 ? 1.5 : 0.4,
        i === 0 ? 0 : Math.sin(ang) * radius * 0.42
      );
      group.add(puff);
    }
    group.position.set(target.x, 38, target.z);
    this.fxGroup.add(group);

    this.acidClouds.push({
      group,
      pos: new THREE.Vector3(target.x, 0, target.z),
      radius,
      age: 0,
      duration: 4.5,
      tickTimer: 0,
    });
  }

  private spawnHyperDrill(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const group = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.62,
      roughness: 0.38,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 1.2,
      roughness: 0.3,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.4, 24, 10), metalMat);
    cone.position.y = 12;
    const spiral = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.45, 6, 18), glowMat);
    spiral.rotation.x = Math.PI / 2;
    spiral.position.y = 7;
    const spiral2 = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.38, 6, 16), glowMat);
    spiral2.rotation.x = Math.PI / 2;
    spiral2.position.y = 14;
    group.add(cone, spiral, spiral2);
    group.position.set(target.x, -22, target.z);
    this.fxGroup.add(group);

    this.hyperDrills.push({
      group,
      cone,
      pos: new THREE.Vector3(target.x, 0, target.z),
      age: 0,
      duration: 2.1,
      hitDone: false,
    });
    this.spawnShockwave(new THREE.Vector3(target.x, 0.25, target.z), radius * 1.1, '#f59e0b', 0.65);
    this.applyExplosionDamage(new THREE.Vector3(target.x, 2, target.z), radius * 0.75, damage * 0.55, impulse * 0.7, '#f59e0b', false);
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.2);
  }

  private firePlasmaNova(target: THREE.Vector3, radius: number, damage: number, impulse: number) {
    const orbGroup = new THREE.Group();
    const inner = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 18, 14),
      new THREE.MeshBasicMaterial({ color: '#fbcfe8', transparent: true, opacity: 0.86 })
    );
    const outer = new THREE.Mesh(
      new THREE.IcosahedronGeometry(5.5, 1),
      new THREE.MeshBasicMaterial({ color: '#ec4899', wireframe: true, transparent: true, opacity: 0.72 })
    );
    orbGroup.add(inner, outer);
    orbGroup.position.set(target.x, Math.max(3.5, target.y + 3), target.z);
    this.fxGroup.add(orbGroup);
    this.transientFx.push({ obj: orbGroup, age: 0, duration: 0.7, kind: 'dome' });

    this.spawnFlashCore(orbGroup.position, 10.5, '#f9a8d4', 0.32);
    this.spawnShockwave(target, radius * 1.15, '#ec4899', 0.75);
    this.spawnShockwave(new THREE.Vector3(target.x, target.y + 4, target.z), radius * 0.8, '#a855f7', 0.6);
    this.spawnParticles(orbGroup.position, 36, 0xec4899, 22, 2.5);
    this.addScorchCrater(new THREE.Vector3(target.x, 0, target.z), 13);
    this.applyExplosionDamage(target, radius, damage, impulse, '#ec4899', true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.6);
  }

  private fireNapalmStrike(target: THREE.Vector3, damage: number, impulse: number) {
    const camFwd = _v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    camFwd.y = 0;
    if (camFwd.lengthSq() < 0.01) camFwd.set(0, 0, -1);
    camFwd.normalize();

    for (let i = 0; i < 6; i++) {
      const along = (i - 2.5) * 6.0;
      const side = (Math.random() - 0.5) * 4.5;
      const pt = new THREE.Vector3(
        target.x + camFwd.x * along - camFwd.z * side,
        0.14,
        target.z + camFwd.z * along + camFwd.x * side
      );
      const startPt = new THREE.Vector3(pt.x - camFwd.x * 16, 46 + i * 2, pt.z - camFwd.z * 16);
      this.spawnProjectile('carpet', startPt, pt, 62);
      this.addScorchCrater(pt, 6.2);

      const poolGeo = new THREE.CircleGeometry(5.2, 20);
      poolGeo.rotateX(-Math.PI / 2);
      const poolMesh = new THREE.Mesh(
        poolGeo,
        new THREE.MeshBasicMaterial({
          color: '#ea580c',
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        })
      );
      poolMesh.position.set(pt.x, 0.12, pt.z);
      this.fxGroup.add(poolMesh);
      this.napalmPools.push({
        mesh: poolMesh,
        pos: pt,
        radius: 6.5,
        age: 0,
        duration: 4.5,
        burnTimer: 0.25,
      });
    }
    this.applyExplosionDamage(target, 11, damage * 0.5, impulse * 0.6, '#dc2626', true);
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

  private spawnSingleDebris(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    scale: THREE.Vector3,
    colorHex: number,
    maxLife: number
  ) {
    const item = this.debrisPool[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.MAX_DEBRIS;

    item.active = true;
    item.pos.copy(pos);
    item.vel.copy(vel);
    item.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    item.angVel.set((Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28);
    item.scale.copy(scale);
    item.color = colorHex;
    item.life = 0;
    item.maxLife = maxLife;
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
    spawnWave = true,
    fromCreatureBattle = false
  ) {
    if (!this.builtCity) return;

    if (spawnWave) {
      this.spawnShockwave(center, radius * 1.12, shockwaveColor, 0.55);
      this.flashLight.position.set(center.x, Math.max(4, center.y + 4), center.z);
      this.flashLight.color.set(shockwaveColor);
      this.flashLight.intensity = 12.5;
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

    // Also chip HP on summoned creatures caught in player weapon / disaster blasts
    if (!fromCreatureBattle && damage > 0 && this.creatureManager) {
      const hitCreature = this.creatureManager.damageCreaturesInArea(
        center,
        radius,
        damage,
        impulse,
        this.makeCreatureFxContext()
      );
      if (hitCreature) {
        this.spawnParticles(center, 6, 0xfbbf24, 9, 0.75);
        this.emitBattleState(false);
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

  private makeCreatureFxContext() {
    return {
      isSoftwareGl: this.isSoftwareGl,
      onAreaDamage: (center: THREE.Vector3, radius: number, damage: number, impulse: number, colorHex: string) => {
        this.applyExplosionDamage(center, radius, damage, impulse, colorHex, true, true);
        this.spawnParticles(center, 10, new THREE.Color(colorHex).getHex(), 11, 1.5);
        soundEngine.playBuildingCollapse();
      },
      onStepShake: (intensity: number) => {
        this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
      },
    };
  }

  private emitBattleState(force = false) {
    if (!this.callbacks.onCreatureBattleChange || !this.creatureManager) return;
    const now = performance.now();
    const state = this.creatureManager.getBattleHudState();
    let hpSum = 0;
    for (const f of state.fighters) hpSum += f.hp;

    const changed =
      state.active !== this.lastBattleActive ||
      state.winnerId !== this.lastBattleWinner ||
      state.fighters.length !== this.lastBattleFighterCount ||
      hpSum !== this.lastBattleHpSum;

    if (!force && !changed) return;
    if (!force && state.fighters.length === this.lastBattleFighterCount && now - this.lastBattleEmitMs < 100) {
      return;
    }
    this.lastBattleEmitMs = now;
    this.lastBattleActive = state.active;
    this.lastBattleWinner = state.winnerId;
    this.lastBattleFighterCount = state.fighters.length;
    this.lastBattleHpSum = hpSum;
    this.callbacks.onCreatureBattleChange(state);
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

    this.cityWipedOut =
      totalBuildings > 0 && (destroyedBuildings >= totalBuildings || destructionPercent >= 99.5);
    if (
      this.cityWipedOut &&
      this.creatureManager &&
      this.creatureManager.getActiveSummonedCount() >= 2 &&
      !this.creatureManager.battleActive
    ) {
      this.creatureManager.setBattleMode(true);
      this.emitBattleState(true);
    }

    this.callbacks.onStatsChange({
      cityId: this.currentCity.id,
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

    if (this.crashFlashTimer > 0) {
      this.crashFlashTimer = Math.max(0, this.crashFlashTimer - dt);
    }

    if (this.playMode === 'backrooms' || this.playMode === 'backrooms_dead') {
      this.updateBackroomsMode(dt);
    } else {
      if (this.playMode === 'fps') {
        this.updateFpsMode(dt);
      } else {
        this.updateCamera(dt);
      }
      this.updateProjectiles(dt);
      this.updateLaser(dt);
      this.updateShockwaves(dt);
      this.updateFlashCores(dt);
      this.updateMushroomClouds(dt);
      this.updateEarthquakes(dt);
      this.updateTornadoes(dt);
      this.updateBlackHoles(dt);
      this.updateAntiGravities(dt);
      this.updateTsunamis(dt);
      this.updateAcidClouds(dt);
      this.updateHyperDrills(dt);
      this.updateNapalmPools(dt);
      this.updateTransientFx(dt);
      this.updateDelayedStrikes(dt);
      this.updateInfectedSegments(dt);
      this.updateFallingSegmentsAndSmoke(dt);
      this.updateTraffic(dt);
      this.builtCity?.pedestrianSystem?.update(
        dt,
        this.currentCity?.terrain === 'river',
        this.playMode === 'fps' ? this.fpsPos : null,
        (pos) => {
          this.spawnParticles(pos, 5, 0x4ade80, 4.2, 0.85);
          soundEngine.playZombieInfect();
        }
      );
      if ((this.builtCity?.pedestrianSystem?.getZombieCount() ?? 0) > 0 && Math.random() < dt * 0.45) {
        soundEngine.playZombieAmbient(this.playMode === 'fps');
      }
      this.creatureManager?.update(dt, this.makeCreatureFxContext());
      this.emitBattleState(false);
      this.updateDebris(dt);
      this.updateParticles(dt);
    }

    if (this.flashLight.intensity > 0.05) {
      this.flashLight.intensity = THREE.MathUtils.damp(this.flashLight.intensity, 0, 8, dt);
    } else {
      this.flashLight.intensity = 0;
    }

    this.emitStats(false);
    this.emitHudState(false);

    if (!this.isSoftwareGl && this.composer && this.bloomEnabled && this.reflectionIntensity > 0.04) {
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

  public enterFpsMode(): boolean {
    if (this.playMode !== 'destruction' || !this.builtCity) return false;
    this.playMode = 'fps';
    this.isPointerDown = false;
    this.isLaserFiring = false;
    this.laserBeamGroup.visible = false;
    this.laserRing.visible = false;
    this.reticleMesh.visible = false;
    soundEngine.stopLaserBeamSound();
    this.controls.enabled = false;
    this.camPresetActive = false;

    // Human-scale near clipping plane & wider immersive FOV
    this.camera.near = 0.05;
    this.camera.fov = 68;
    this.camera.updateProjectionMatrix();

    // Find a clean sidewalk spot near an active pedestrian or safe road margin
    const safePed = this.builtCity.pedestrianSystem?.agents.find(
      (a) => a.active && !a.flung && Math.abs(a.pos.x) < 42 && Math.abs(a.pos.z) < 42
    );
    if (safePed) {
      this.fpsPos.set(safePed.pos.x, safePed.baseY, safePed.pos.z);
    } else {
      this.fpsPos.set(2.5, 0, 14);
    }
    this.resolveCityBuildingCollisions(this.fpsPos, 0.35);

    this.fpsVelY = 0;
    this.fpsOnGround = true;
    this.fpsYaw = 0;
    this.fpsPitch = 0;
    this.fpsStamina = 100;
    this.fpsGraceTimer = 1.25;
    this.fpsCurrentFov = 68;
    this.fpsStrafeTilt = 0;
    this.fpsAiming = false;
    this.fpsAimBlend = 0;
    this.fpsScopeZoom = 4;
    this.fpsRangeMeters = null;
    this.fpsMuzzleLight.intensity = 0;
    this.gtaHits = 0;
    this.fpsViewModelGroup.visible = true;
    this.renderer.domElement.style.cursor = 'crosshair';
    this.emitHudState(true);
    return true;
  }

  public exitFpsMode(): boolean {
    // Strictly LOCKED while inside Backrooms until killed by the monster!
    if (this.playMode === 'backrooms' || this.playMode === 'backrooms_dead') {
      return false;
    }
    if (this.playMode !== 'fps') return false;

    this.playMode = 'destruction';
    this.fpsViewModelGroup.visible = false;
    this.fpsDragLooking = false;
    this.fpsDragButton = -1;
    this.fpsMuzzleLight.intensity = 0;
    this.fpsCurrentFov = 68;
    this.fpsStrafeTilt = 0;
    this.fpsVelY = 0;
    this.fpsOnGround = true;
    this.fpsAiming = false;
    this.fpsAimBlend = 0;
    this.fpsRangeMeters = null;
    this.virtualSprint = false;
    this.joystickVec.set(0, 0);
    for (const k of Object.keys(this.fpsKeys)) {
      this.fpsKeys[k] = false;
    }
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }

    this.camera.near = 0.5;
    this.camera.fov = 48;
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.order = 'XYZ';
    this.camera.rotation.z = 0;
    this.camera.updateProjectionMatrix();

    this.applyAtmosphere();
    this.controls.target.set(this.fpsPos.x, 4, this.fpsPos.z);
    this.controls.enabled = !this.uiPaused;
    this.controls.update();
    this.setInteractionMode(this.interactionMode);

    this.camPresetActive = true;
    this.camTargetPos.set(this.fpsPos.x + 26, 22, this.fpsPos.z + 28);
    this.camTargetLook.set(this.fpsPos.x, 4, this.fpsPos.z);
    this.emitHudState(true);
    return true;
  }

  public setVirtualJoystick(x: number, y: number) {
    this.joystickVec.set(THREE.MathUtils.clamp(x, -1, 1), THREE.MathUtils.clamp(y, -1, 1));
  }

  public setVirtualSprint(sprinting: boolean) {
    this.virtualSprint = sprinting;
  }

  public fpsJump() {
    if (this.playMode !== 'fps' && this.playMode !== 'backrooms') return;
    if (this.fpsOnGround) {
      this.fpsVelY = this.playMode === 'backrooms' ? 5.2 : 3.8;
      this.fpsOnGround = false;
    }
  }

  public setFpsHotbar(weapons: FpsWeaponId[]) {
    this.fpsHotbarWeapons = [...weapons];
  }

  public setFpsInventoryOpen(open: boolean) {
    this.fpsInventoryOpen = open;
    if (open) {
      this.fpsDragLooking = false;
      this.fpsDragButton = -1;
      if (this.fpsAiming) {
        this.fpsAiming = false;
        this.fpsRangeMeters = null;
        this.emitHudState(true);
      }
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
  }

  private isSniperClassWeapon(weapon: FpsWeaponId = this.fpsWeapon): boolean {
    return weapon === 'sniper' || weapon === 'railgun_fps';
  }

  public fpsToggleAim(forceState?: boolean) {
    if (this.playMode !== 'fps' || this.fpsInventoryOpen) return;
    const next = typeof forceState === 'boolean' ? forceState : !this.fpsAiming;
    if (next === this.fpsAiming) return;
    this.fpsAiming = next;
    if (!next) {
      this.fpsRangeMeters = null;
      if (this.playMode === 'fps') {
        this.fpsViewModelGroup.visible = true;
      }
    }
    soundEngine.playGtaScopeToggle(next);
    this.emitHudState(true);
  }

  public fpsCycleScopeZoom() {
    if (this.playMode !== 'fps' || this.fpsInventoryOpen || !this.isSniperClassWeapon()) return;
    if (!this.fpsAiming) {
      this.fpsAiming = true;
      this.fpsScopeZoom = 4;
      soundEngine.playGtaScopeToggle(true);
    } else {
      this.fpsScopeZoom = this.fpsScopeZoom === 4 ? 8 : 4;
      soundEngine.playGtaScopeToggle(this.fpsScopeZoom === 8);
    }
    this.emitHudState(true);
  }

  public fpsSelectWeapon(weapon: FpsWeaponId) {
    if (this.fpsWeapon === weapon) return;
    this.fpsWeapon = weapon;
    this.fpsAiming = false;
    this.fpsRangeMeters = null;
    this.fpsViewModelGroup.visible = this.playMode === 'fps';
    (Object.keys(this.fpsWeaponMeshes) as FpsWeaponId[]).forEach((w) => {
      if (this.fpsWeaponMeshes[w]) {
        this.fpsWeaponMeshes[w].visible = w === weapon;
      }
    });
    if (this.fpsRpgWarhead) {
      this.fpsRpgWarhead.visible = true;
    }
    this.fpsMuzzleFlash.position.set(
      0,
      weapon === 'rpg' ? 0.058 : weapon === 'minigun' ? 0.008 : 0.036,
      weapon === 'pistol' || weapon === 'plasma_pistol'
        ? -0.22
        : weapon === 'sniper'
          ? -0.56
          : weapon === 'rpg'
            ? -0.52
            : -0.46
    );
    soundEngine.playGtaWeaponSwap();
    this.emitHudState(true);
  }

  private intersectTrafficCarRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { car: TrafficCar; dist: number; point: THREE.Vector3 } | null {
    if (!this.builtCity) return null;
    let bestCar: TrafficCar | null = null;
    let bestDist = maxDist;
    const hx = 0.78;
    const hy = 0.36;
    const hz = 0.38;

    for (const car of this.builtCity.trafficCars) {
      if (!car.active || car.flung) continue;
      const cos = Math.cos(-car.rot.y);
      const sin = Math.sin(-car.rot.y);
      const dx = origin.x - car.pos.x;
      const dy = origin.y - (car.pos.y + 0.14);
      const dz = origin.z - car.pos.z;

      const ox = dx * cos - dz * sin;
      const oz = dx * sin + dz * cos;
      const rx = dir.x * cos - dir.z * sin;
      const rz = dir.x * sin + dir.z * cos;

      let tMin = 0.08;
      let tMax = bestDist;

      // X slab
      if (Math.abs(rx) < 1e-6) {
        if (ox < -hx || ox > hx) continue;
      } else {
        const inv = 1 / rx;
        let t1 = (-hx - ox) * inv;
        let t2 = (hx - ox) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      // Y slab
      if (Math.abs(dir.y) < 1e-6) {
        if (dy < -hy || dy > hy) continue;
      } else {
        const inv = 1 / dir.y;
        let t1 = (-hy - dy) * inv;
        let t2 = (hy - dy) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      // Z slab
      if (Math.abs(rz) < 1e-6) {
        if (oz < -hz || oz > hz) continue;
      } else {
        const inv = 1 / rz;
        let t1 = (-hz - oz) * inv;
        let t2 = (hz - oz) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin < bestDist && tMax >= 0.08) {
        bestDist = tMin;
        bestCar = car;
      }
    }

    if (!bestCar) return null;
    return {
      car: bestCar,
      dist: bestDist,
      point: origin.clone().addScaledVector(dir, bestDist),
    };
  }

  private fireSingleBulletRay(
    camPos: THREE.Vector3,
    rayDir: THREE.Vector3,
    muzzleWorld: THREE.Vector3,
    damage: number,
    pedDamage: number,
    tracerColor: number,
    maxRange = 54,
    tracerRadius = 0.017,
    pedRadiusScale = 1.0
  ) {
    if (!this.builtCity) return { hitPt: camPos.clone().addScaledVector(rayDir, maxRange), hitDist: maxRange };
    let hitDist = maxRange;
    let impactPt = camPos.clone().addScaledVector(rayDir, maxRange);

    // 1. Raycast environment (buildings & ground) first to establish true occlusion depth
    this.raycaster.set(camPos, rayDir);
    const targets: THREE.Object3D[] = [this.builtCity.groundCollider];
    for (const seg of this.builtCity.segments) {
      if (!seg.destroyed) targets.push(seg.mesh);
    }
    const envHits = this.raycaster.intersectObjects(targets, false);
    const envHit = envHits.length > 0 && envHits[0].distance < maxRange ? envHits[0] : null;
    const envDist = envHit ? envHit.distance : maxRange;

    // 2. Raycast traffic cars closer than any occluding building/ground
    const carHit = this.intersectTrafficCarRay(camPos, rayDir, envDist);
    const carOrEnvDist = carHit ? carHit.dist : envDist;

    // 3. Raycast summoned giant creatures closer than car & building
    const creatureHit = this.creatureManager?.intersectCreatureRay(
      camPos,
      rayDir,
      Math.min(maxRange, carOrEnvDist)
    );
    const maxPedDist = creatureHit ? creatureHit.dist : Math.min(maxRange, carOrEnvDist);

    // 4. Exact ray-capsule test on pedestrians/zombies closer than creature, car & building
    const pedHit = this.builtCity.pedestrianSystem?.hitByRay(
      camPos,
      rayDir,
      maxPedDist,
      pedDamage,
      13.5,
      pedRadiusScale
    );

    if (pedHit?.hit && pedHit.hitPos) {
      hitDist = camPos.distanceTo(pedHit.hitPos);
      impactPt = pedHit.hitPos.clone();
      this.gtaHits += 1;
      this.spawnParticles(pedHit.hitPos, 5, pedHit.wasZombie ? 0x4ade80 : 0xef4444, 5.5, 0.55);
      soundEngine.playGtaPunch(true);
    } else if (creatureHit && this.creatureManager) {
      hitDist = creatureHit.dist;
      impactPt = creatureHit.point.clone();
      this.gtaHits += 1;
      this.creatureManager.damageCreatureById(
        creatureHit.id,
        Math.max(12, Math.min(165, damage * 0.55)),
        impactPt,
        10,
        this.makeCreatureFxContext(),
        false
      );
      this.spawnParticles(impactPt, 7, 0xfbbf24, 7.5, 0.85);
      this.spawnFlashCore(impactPt, 1.8, '#fde047', 0.11);
      soundEngine.playGtaPunch(true);
      this.emitBattleState(true);
    } else if (carHit) {
      hitDist = carHit.dist;
      impactPt = carHit.point;
      this.gtaHits += 1;
      const car = carHit.car;
      car.flung = true;
      car.respawnTimer = 4.5;
      car.vel.set(rayDir.x * 11, 8.8, rayDir.z * 11);
      car.angVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      soundEngine.playVehicleCrashImpact();
      this.spawnParticles(impactPt, 8, 0xfbbf24, 7, 0.85);
      this.spawnFlashCore(impactPt, 2.2, '#fde047', 0.14);
    } else if (envHit) {
      hitDist = envHit.distance;
      const hitObj = envHit.object;
      impactPt = envHit.point.clone();
      this.spawnParticles(impactPt, 4, tracerColor, 4.8, 0.5);
      const hitSeg = this.builtCity.segments.find((s) => s.mesh === hitObj);
      if (hitSeg && !hitSeg.destroyed) {
        this.damageSegment(hitSeg, damage, impactPt, 10);
        if (hitSeg.destroyed) {
          this.updateUnsupportedSettling(new Set([hitSeg.buildingId]));
          soundEngine.playBuildingCollapse();
          this.checkLandmarkStatus();
        }
        this.statsDirty = true;
      }
    }

    const tracerEnd = impactPt;
    const segLen = Math.max(0.2, muzzleWorld.distanceTo(tracerEnd));
    const tracerGeo = new THREE.CylinderGeometry(tracerRadius, tracerRadius, segLen, 5);
    tracerGeo.rotateX(Math.PI / 2);
    const tracer = new THREE.Mesh(
      tracerGeo,
      new THREE.MeshBasicMaterial({ color: tracerColor, transparent: true, opacity: 0.92 })
    );
    tracer.position.copy(muzzleWorld).lerp(tracerEnd, 0.5);
    tracer.lookAt(tracerEnd);
    this.fxGroup.add(tracer);
    this.transientFx.push({ obj: tracer, age: 0, duration: 0.095, kind: 'beam' });
    return { hitPt: impactPt, hitDist };
  }

  public fpsFireGun() {
    if (this.playMode !== 'fps' || !this.builtCity || this.fpsInventoryOpen) return;
    const now = performance.now();
    const cooldownMap: Record<FpsWeaponId, number> = {
      pistol: 140,
      smg: 62,
      rifle: 88,
      shotgun: 560,
      sniper: 680,
      grenade_launcher: 520,
      rpg: 920,
      minigun: 58,
      flamethrower: 68,
      railgun_fps: 760,
      plasma_pistol: 175,
      shockwave_cannon: 460,
    };
    if (now - this.lastGunShotMs < cooldownMap[this.fpsWeapon]) return;
    this.lastGunShotMs = now;

    this.gunRecoilTimer =
      this.fpsWeapon === 'rpg' || this.fpsWeapon === 'sniper' || this.fpsWeapon === 'railgun_fps'
        ? 0.34
        : this.fpsWeapon === 'shotgun' || this.fpsWeapon === 'grenade_launcher' || this.fpsWeapon === 'shockwave_cannon'
          ? 0.26
          : this.fpsWeapon === 'minigun' || this.fpsWeapon === 'smg' || this.fpsWeapon === 'flamethrower'
            ? 0.07
            : 0.13;

    if (this.fpsWeapon !== 'flamethrower' && this.fpsWeapon !== 'shockwave_cannon') {
      this.muzzleFlashTimer = this.fpsWeapon === 'minigun' || this.fpsWeapon === 'smg' ? 0.045 : 0.068;
      this.fpsMuzzleFlash.visible = true;
      this.fpsMuzzleFlash.scale.setScalar(
        this.fpsWeapon === 'shotgun' || this.fpsWeapon === 'rpg' || this.fpsWeapon === 'sniper'
          ? 1.55
          : this.fpsWeapon === 'minigun'
            ? 1.25
            : 1.0
      );
      this.fpsMuzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.fpsMuzzleLight.intensity =
        this.fpsWeapon === 'shotgun' || this.fpsWeapon === 'rpg' || this.fpsWeapon === 'railgun_fps'
          ? 9.5
          : 6.2;
    }

    soundEngine.playGtaGunshot(this.fpsWeapon);

    this.camera.updateMatrixWorld();
    const camPos = this.camera.position.clone();
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);

    const muzzleFwdDist = this.fpsWeapon === 'pistol' || this.fpsWeapon === 'plasma_pistol' ? 0.52 : 0.72;
    const muzzleWorld = camPos
      .clone()
      .addScaledVector(camFwd, muzzleFwdDist)
      .addScaledVector(camRight, 0.2)
      .add(new THREE.Vector3(0, -0.09, 0));

    if (this.fpsWeapon === 'rpg') {
      if (this.fpsRpgWarhead) this.fpsRpgWarhead.visible = false;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
      const targetPt = camPos.clone().addScaledVector(camFwd, 68);
      this.spawnProjectile(
        'rpg_rocket',
        muzzleWorld.clone().addScaledVector(camFwd, 0.25),
        targetPt,
        46,
        camFwd.clone().multiplyScalar(46),
        1.8
      );
      this.emitHudState(true);
      return;
    }

    if (this.fpsWeapon === 'grenade_launcher') {
      this.fpsGrenadeDrumAngle += Math.PI / 3;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.26);
      const targetPt = camPos.clone().addScaledVector(camFwd, 36);
      const launchVel = camFwd.clone().multiplyScalar(25).add(new THREE.Vector3(0, 5.2, 0));
      this.spawnProjectile(
        'grenade_40mm',
        muzzleWorld.clone().addScaledVector(camFwd, 0.2),
        targetPt,
        25,
        launchVel,
        15.5
      );
      this.emitHudState(true);
      return;
    }

    if (this.fpsWeapon === 'flamethrower') {
      for (let f = 0; f < 5; f++) {
        const pPos = muzzleWorld
          .clone()
          .addScaledVector(camFwd, 0.5 + f * 1.15)
          .addScaledVector(camRight, (Math.random() - 0.5) * 0.45)
          .add(new THREE.Vector3(0, (Math.random() - 0.5) * 0.28, 0));
        this.spawnParticles(pPos, 2, Math.random() > 0.35 ? 0xf97316 : 0xfef08a, 7.5, 0.95);
      }
      const flameCenter = camPos.clone().addScaledVector(camFwd, 6.2);
      const pedHit = this.builtCity.pedestrianSystem?.hitInRayOrCone(camPos, camFwd, 15, 0.84, 55, 8.5);
      if (pedHit?.hit && pedHit.hitPos) {
        this.gtaHits += 1;
        this.spawnParticles(pedHit.hitPos, 5, 0xf97316, 6, 0.7);
      }
      this.flingCarsNear(flameCenter, 5.2, 12);
      this.applyExplosionDamage(flameCenter, 4.4, 24, 6, '#f97316', false);
      this.emitHudState(true);
      return;
    }

    if (this.fpsWeapon === 'shockwave_cannon') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
      const blastPt = camPos.clone().addScaledVector(camFwd, 8.5);
      this.spawnShockwave(new THREE.Vector3(blastPt.x, Math.max(0.4, camPos.y - 0.3), blastPt.z), 14, '#2dd4bf', 0.42);
      this.spawnParticles(blastPt, 14, 0x2dd4bf, 12, 1.15);
      this.flingCarsNear(blastPt, 13, 34);
      const pedHit = this.builtCity.pedestrianSystem?.hitInRayOrCone(camPos, camFwd, 20, 0.72, 120, 26);
      if (pedHit?.hit) this.gtaHits += 2;
      this.applyExplosionDamage(blastPt, 7.5, 110, 28, '#2dd4bf', false);
      this.emitHudState(true);
      return;
    }

    if (this.fpsWeapon === 'railgun_fps') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
      const railRange = this.fpsAiming ? 175 : 120;
      const res = this.fireSingleBulletRay(camPos, camFwd, muzzleWorld, 220, 200, 0x38bdf8, railRange, 0.048, 1.0);
      this.applyExplosionDamage(res.hitPt, 6.5, 220, 28, '#38bdf8', true);
      this.spawnFlashCore(res.hitPt, 4.2, '#e0f2fe', 0.2);
      this.spawnParticles(res.hitPt, 18, 0x38bdf8, 14, 1.4);
      this.emitHudState(true);
      return;
    }

    if (this.fpsWeapon === 'plasma_pistol') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.1);
      const res = this.fireSingleBulletRay(camPos, camFwd, muzzleWorld, 88, 95, 0xc084fc, 64, 0.036);
      this.spawnFlashCore(res.hitPt, 2.2, '#f3e8ff', 0.14);
      this.spawnParticles(res.hitPt, 10, 0xc084fc, 9, 0.85);
      this.emitHudState(true);
      return;
    }

    // Eject brass shell casing for ballistic firearms
    const casingPos = camPos
      .clone()
      .addScaledVector(camFwd, 0.34)
      .addScaledVector(camRight, 0.22)
      .add(new THREE.Vector3(0, -0.1, 0));
    const casingVel = camRight
      .clone()
      .multiplyScalar(2.4 + Math.random() * 1.1)
      .add(new THREE.Vector3(0, 1.85 + Math.random() * 0.55, 0))
      .addScaledVector(camFwd, -0.4);
    this.spawnSingleDebris(
      casingPos,
      casingVel,
      this.fpsWeapon === 'shotgun'
        ? new THREE.Vector3(0.018, 0.018, 0.044)
        : new THREE.Vector3(0.012, 0.012, 0.032),
      this.fpsWeapon === 'shotgun' ? 0xdc2626 : 0xfacc15,
      1.2
    );

    if (this.fpsWeapon === 'shotgun') {
      this.fpsShotgunPumpAnim = 0.36;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.26);
      for (let p = 0; p < 7; p++) {
        const spreadDir = camFwd
          .clone()
          .addScaledVector(camRight, (Math.random() - 0.5) * 0.14)
          .addScaledVector(camUp, (Math.random() - 0.5) * 0.1)
          .normalize();
        this.fireSingleBulletRay(camPos, spreadDir, muzzleWorld, 36, 48, 0xfb923c);
      }
    } else if (this.fpsWeapon === 'sniper') {
      this.shakeIntensity = Math.max(this.shakeIntensity, this.fpsAiming ? 0.22 : 0.3);
      const sniperRange = this.fpsAiming ? 185 : 130;
      const sniperDmg = this.fpsAiming ? 290 : 230;
      const res = this.fireSingleBulletRay(camPos, camFwd, muzzleWorld, sniperDmg, 220, 0x22d3ee, sniperRange, 0.028, 1.0);
      this.spawnFlashCore(res.hitPt, 2.4, '#67e8f9', 0.14);
      this.spawnParticles(res.hitPt, 14, 0x67e8f9, 11, 0.95);
    } else if (this.fpsWeapon === 'minigun') {
      this.fpsMinigunSpeed = 28;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.08);
      const spreadDir = camFwd
        .clone()
        .addScaledVector(camRight, (Math.random() - 0.5) * 0.045)
        .addScaledVector(camUp, (Math.random() - 0.5) * 0.045)
        .normalize();
      this.fireSingleBulletRay(camPos, spreadDir, muzzleWorld, 38, 52, 0xfef08a);
    } else if (this.fpsWeapon === 'smg') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.05);
      const spreadDir = camFwd
        .clone()
        .addScaledVector(camRight, (Math.random() - 0.5) * 0.036)
        .addScaledVector(camUp, (Math.random() - 0.5) * 0.036)
        .normalize();
      this.fireSingleBulletRay(camPos, spreadDir, muzzleWorld, 34, 48, 0xbae6fd);
    } else if (this.fpsWeapon === 'rifle') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.09);
      const spreadDir = camFwd
        .clone()
        .addScaledVector(camRight, (Math.random() - 0.5) * 0.022)
        .addScaledVector(camUp, (Math.random() - 0.5) * 0.022)
        .normalize();
      this.fireSingleBulletRay(camPos, spreadDir, muzzleWorld, 64, 72, 0xfde047);
    } else {
      this.fireSingleBulletRay(camPos, camFwd, muzzleWorld, 52, 65, 0xfef08a);
    }

    this.emitHudState(true);
  }

  public fpsPunch() {
    if (this.playMode !== 'fps' || !this.builtCity) return;
    if (this.punchAnimTimer > 0.08) return;
    this.punchAnimTimer = 0.24;

    const camPos = _v1.copy(this.camera.position);
    const camFwd = _v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    const pedHit = this.builtCity.pedestrianSystem?.hitInRayOrCone(
      camPos,
      camFwd,
      2.65,
      0.42,
      55,
      12.5
    );
    if (pedHit?.hit && pedHit.hitPos) {
      soundEngine.playGtaPunch(true);
      this.gtaHits += 1;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
      this.spawnParticles(pedHit.hitPos, 6, pedHit.wasZombie ? 0x4ade80 : 0xfbbf24, 5.0, 0.55);
      this.emitHudState(true);
      return;
    }

    // Punch nearby car
    for (const car of this.builtCity.trafficCars) {
      if (!car.active || car.flung) continue;
      if (car.pos.distanceTo(this.fpsPos) < 2.2) {
        soundEngine.playGtaPunch(true);
        soundEngine.playVehicleCrashImpact();
        this.gtaHits += 1;
        car.flung = true;
        car.respawnTimer = 4.2;
        car.vel.set(camFwd.x * 7.5, 6.2, camFwd.z * 7.5);
        car.angVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
        this.spawnParticles(car.pos, 5, 0xe2e8f0, 5.5, 0.5);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.2);
        this.emitHudState(true);
        return;
      }
    }

    const creaturePunchHit = this.creatureManager?.intersectCreatureRay(camPos, camFwd, 4.0);
    if (creaturePunchHit && this.creatureManager) {
      soundEngine.playGtaPunch(true);
      this.gtaHits += 1;
      this.creatureManager.damageCreatureById(
        creaturePunchHit.id,
        28,
        creaturePunchHit.point,
        9,
        this.makeCreatureFxContext(),
        false
      );
      this.spawnParticles(creaturePunchHit.point, 7, 0xfbbf24, 6.0, 0.65);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.2);
      this.emitBattleState(true);
      this.emitHudState(true);
      return;
    }

    soundEngine.playGtaPunch(false);
  }

  public finishBackroomsDeath(): boolean {
    if (this.playMode !== 'backrooms_dead') return false;
    this.cleanupBackroomsToCity();
    return true;
  }

  private resolveCityBuildingCollisions(pos: THREE.Vector3, radius: number) {
    if (!this.builtCity) return;
    for (const seg of this.builtCity.segments) {
      if (seg.destroyed) continue;
      seg.mesh.getWorldPosition(seg.worldPos);
      const segBottom = seg.worldPos.y - seg.halfExtents.y;
      const segTop = seg.worldPos.y + seg.halfExtents.y;
      if (segBottom > pos.y + 0.72 || segTop < pos.y + 0.05) continue;

      const hx = seg.halfExtents.x + radius;
      const hz = seg.halfExtents.z + radius;
      const dx = pos.x - seg.worldPos.x;
      const dz = pos.z - seg.worldPos.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        const penX = hx - Math.abs(dx);
        const penZ = hz - Math.abs(dz);
        if (penX < penZ) {
          pos.x += dx >= 0 ? penX : -penX;
        } else {
          pos.z += dz >= 0 ? penZ : -penZ;
        }
      }
    }
    pos.x = THREE.MathUtils.clamp(pos.x, -56, 56);
    pos.z = THREE.MathUtils.clamp(pos.z, -56, 56);
  }

  private getMovementAxesInput(dt: number, eyeHeight: number) {
    // ArrowLeft/ArrowRight smoothly turn yaw for 1-handed keyboard navigation
    if (this.fpsKeys['ArrowLeft']) this.fpsYaw += 2.1 * dt;
    if (this.fpsKeys['ArrowRight']) this.fpsYaw -= 2.1 * dt;

    let fwd = (this.fpsKeys['KeyW'] || this.fpsKeys['ArrowUp'] ? 1 : 0) -
      (this.fpsKeys['KeyS'] || this.fpsKeys['ArrowDown'] ? 1 : 0);
    let strafe = (this.fpsKeys['KeyD'] ? 1 : 0) - (this.fpsKeys['KeyA'] ? 1 : 0);

    fwd += this.joystickVec.y;
    strafe += this.joystickVec.x;

    const len = Math.hypot(fwd, strafe);
    if (len > 1) {
      fwd /= len;
      strafe /= len;
    }

    const wantSprint =
      !!(this.fpsKeys['ShiftLeft'] || this.fpsKeys['ShiftRight'] || this.virtualSprint) && len > 0.12;
    let sprinting = false;
    if (wantSprint && this.fpsStamina > 3) {
      sprinting = true;
      this.fpsStamina = Math.max(0, this.fpsStamina - 28 * dt);
    } else {
      this.fpsStamina = Math.min(100, this.fpsStamina + 18 * dt);
    }

    const sinY = Math.sin(this.fpsYaw);
    const cosY = Math.cos(this.fpsYaw);
    const dirX = -sinY * fwd + cosY * strafe;
    const dirZ = -cosY * fwd - sinY * strafe;

    return { dirX, dirZ, strafe, moving: len > 0.08, sprinting, eyeHeight };
  }

  private updateFpsMode(dt: number) {
    if (!this.builtCity) return;
    this.fpsGraceTimer = Math.max(0, this.fpsGraceTimer - dt);
    this.fpsIdleClock += dt;

    const { dirX, dirZ, strafe, moving, sprinting } = this.getMovementAxesInput(dt, 0.62);
    const speed = sprinting ? 7.2 : 4.2;

    this.fpsPos.x += dirX * speed * dt;
    this.fpsPos.z += dirZ * speed * dt;
    this.resolveCityBuildingCollisions(this.fpsPos, 0.34);

    // Bridge floor elevation for river cities
    let groundY = 0.02;
    if (this.currentCity?.terrain === 'river' && Math.abs(this.fpsPos.x) < 3.6 && Math.abs(this.fpsPos.z) < 28) {
      const distFromBank = Math.max(0, 27 - Math.abs(this.fpsPos.z));
      groundY = Math.min(3.75, 0.02 + (distFromBank / 9) * 3.68);
    }

    if (!this.fpsOnGround) {
      this.fpsVelY -= 14 * dt;
      this.fpsPos.y += this.fpsVelY * dt;
      if (this.fpsPos.y <= groundY) {
        this.fpsPos.y = groundY;
        this.fpsVelY = 0;
        this.fpsOnGround = true;
      }
    } else {
      this.fpsPos.y = THREE.MathUtils.damp(this.fpsPos.y, groundY, 16, dt);
    }

    // Check collision against live Traffic Cars & nearby honk/engine audio
    for (const car of this.builtCity.trafficCars) {
      if (!car.active || car.flung) continue;
      const carSpd = car.currentSpeed ?? car.speed;
      if (carSpd < 0.9) continue;
      const dx = this.fpsPos.x - car.pos.x;
      const dz = this.fpsPos.z - car.pos.z;
      const flatDistSq = dx * dx + dz * dz;
      if (flatDistSq < 38) {
        soundEngine.playVehiclePassBy(carSpd / 5);
        if (flatDistSq < 18 && Math.random() < dt * 2.2) {
          soundEngine.playVehicleHorn();
        }
      }
      if (this.fpsGraceTimer <= 0) {
        const cos = Math.cos(-car.rot.y);
        const sin = Math.sin(-car.rot.y);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) < 0.92 && Math.abs(lz) < 0.56 && Math.abs(this.fpsPos.y - car.pos.y) < 0.85) {
          this.triggerCarCrashToBackrooms();
          return;
        }
      }
    }

    // Dynamic sprint / ADS / sniper scope FOV + viewmodel visibility
    const isSniper = this.isSniperClassWeapon();
    const isScoped = this.fpsAiming && isSniper;
    this.fpsViewModelGroup.visible = !isScoped;
    this.fpsAimBlend = THREE.MathUtils.damp(this.fpsAimBlend, this.fpsAiming && !isScoped ? 1 : 0, 14, dt);

    const targetFov = isScoped
      ? this.fpsScopeZoom === 8
        ? 8.5
        : 17
      : this.fpsAiming
        ? 45
        : sprinting
          ? 74
          : 68;
    if (Math.abs(this.fpsCurrentFov - targetFov) > 0.05) {
      this.fpsCurrentFov = THREE.MathUtils.damp(this.fpsCurrentFov, targetFov, 16, dt);
      this.camera.fov = this.fpsCurrentFov;
      this.camera.updateProjectionMatrix();
    }
    this.fpsStrafeTilt = THREE.MathUtils.damp(this.fpsStrafeTilt, isScoped ? 0 : -strafe * 0.022, 10, dt);

    // Walk head-bob + subtle idle breathing sway (stabilized when aiming)
    const swayScale = isScoped ? 0.12 : this.fpsAiming ? 0.35 : 1.0;
    if (moving && this.fpsOnGround) {
      this.fpsWalkClock += dt * (sprinting ? 14 : 9.5);
    }
    const bobY = moving && this.fpsOnGround ? Math.sin(this.fpsWalkClock) * 0.024 * swayScale : 0;
    const bobX = moving && this.fpsOnGround ? Math.cos(this.fpsWalkClock * 0.5) * 0.015 * swayScale : 0;
    const breathY = Math.sin(this.fpsIdleClock * 2.1) * 0.004 * swayScale;
    const breathX = Math.cos(this.fpsIdleClock * 1.3) * 0.003 * swayScale;

    this.camera.position.set(this.fpsPos.x, this.fpsPos.y + 0.62 + bobY, this.fpsPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.fpsPitch, this.fpsYaw, this.fpsStrafeTilt);

    if (this.shakeIntensity > 0.02) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.3;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.25;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 8, dt);
    }

    // Live scope laser rangefinder raycast (matches exact bullet target under crosshair)
    if (isScoped) {
      this.fpsRangeClock += dt;
      if (this.fpsRangeClock >= 0.12) {
        this.fpsRangeClock = 0;
        const fwd = _v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
        this.raycaster.set(this.camera.position, fwd);
        const targets: THREE.Object3D[] = [this.builtCity.groundCollider];
        for (const seg of this.builtCity.segments) {
          if (!seg.destroyed) targets.push(seg.mesh);
        }
        const hits = this.raycaster.intersectObjects(targets, false);
        let dist: number | null = hits.length > 0 && hits[0].distance <= 220 ? hits[0].distance : null;
        const carHit = this.intersectTrafficCarRay(this.camera.position, fwd, dist ?? 220);
        if (carHit) {
          dist = carHit.dist;
        }
        const pedDist = this.builtCity.pedestrianSystem?.raycast(this.camera.position, fwd, dist ?? 220, 1.0);
        if (pedDist !== null && pedDist !== undefined) {
          dist = pedDist;
        }
        this.fpsRangeMeters = dist !== null ? Number(dist.toFixed(1)) : null;
        this.emitHudState(false);
      }
    }

    // Viewmodel sway, recoil, slide blowback, muzzle light & fist punch animation
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.fpsMuzzleFlash.visible = false;
    }
    if (this.fpsMuzzleLight.intensity > 0.02) {
      this.fpsMuzzleLight.intensity = THREE.MathUtils.damp(this.fpsMuzzleLight.intensity, 0, 28, dt);
    } else {
      this.fpsMuzzleLight.intensity = 0;
    }

    this.gunRecoilTimer = Math.max(0, this.gunRecoilTimer - dt);
    const recoilDur =
      this.fpsWeapon === 'rpg'
        ? 0.36
        : this.fpsWeapon === 'shotgun'
          ? 0.28
          : this.fpsWeapon === 'minigun'
            ? 0.07
            : 0.13;
    const recoilT = this.gunRecoilTimer / recoilDur;
    const recoilKickZ = this.fpsWeapon === 'rpg' ? 0.095 : this.fpsWeapon === 'shotgun' ? 0.08 : 0.055;
    const recoilKickPitch = this.fpsWeapon === 'rpg' ? 0.48 : this.fpsWeapon === 'shotgun' ? 0.42 : 0.32;

    const adsX = THREE.MathUtils.lerp(0.21, 0.06, this.fpsAimBlend);
    const adsY = THREE.MathUtils.lerp(-0.17, -0.118, this.fpsAimBlend);
    const adsZ = THREE.MathUtils.lerp(-0.34, -0.27, this.fpsAimBlend);

    this.fpsGunPivot.position.set(
      adsX + bobX * 0.45 + breathX,
      adsY + bobY * 0.4 + breathY + recoilT * 0.026,
      adsZ + recoilT * recoilKickZ
    );
    this.fpsGunPivot.rotation.set(recoilT * recoilKickPitch, 0, -strafe * 0.035 * (1 - this.fpsAimBlend * 0.6));
    this.fpsSlideMesh.position.z = -0.048 + recoilT * 0.048;

    // Minigun rotating barrels spin-up / spin-down
    if (this.fpsMinigunBarrels) {
      this.fpsMinigunSpin += this.fpsMinigunSpeed * dt;
      this.fpsMinigunBarrels.rotation.z = this.fpsMinigunSpin;
      this.fpsMinigunSpeed = THREE.MathUtils.damp(this.fpsMinigunSpeed, 0, 5.5, dt);
    }

    // Shotgun pump-rack slide animation
    if (this.fpsShotgunPump) {
      this.fpsShotgunPumpAnim = Math.max(0, this.fpsShotgunPumpAnim - dt);
      const pumpPhase =
        this.fpsShotgunPumpAnim > 0 ? Math.sin((this.fpsShotgunPumpAnim / 0.36) * Math.PI) : 0;
      this.fpsShotgunPump.position.z = -0.24 + pumpPhase * 0.068;
    }

    // Restore RPG warhead after rocket reload completes
    if (this.fpsRpgWarhead && !this.fpsRpgWarhead.visible && performance.now() - this.lastGunShotMs > 760) {
      this.fpsRpgWarhead.visible = true;
    }

    // Rotate 40mm grenade drum smoothly
    if (this.fpsGrenadeDrum) {
      this.fpsGrenadeDrum.rotation.z = THREE.MathUtils.damp(
        this.fpsGrenadeDrum.rotation.z,
        this.fpsGrenadeDrumAngle,
        14,
        dt
      );
    }

    // Flicker flamethrower pilot flame
    if (this.fpsFlamePilot && this.fpsWeapon === 'flamethrower') {
      this.fpsFlamePilot.scale.setScalar(0.85 + Math.sin(this.fpsIdleClock * 28) * 0.25);
    }

    // Continuous fire when holding G key in FPS mode for automatic weapons
    if (
      !this.fpsInventoryOpen &&
      this.fpsKeys['KeyG'] &&
      (this.fpsWeapon === 'rifle' ||
        this.fpsWeapon === 'minigun' ||
        this.fpsWeapon === 'smg' ||
        this.fpsWeapon === 'flamethrower')
    ) {
      this.fpsFireGun();
    }

    this.punchAnimTimer = Math.max(0, this.punchAnimTimer - dt);
    const punchPhase = this.punchAnimTimer > 0 ? Math.sin((this.punchAnimTimer / 0.24) * Math.PI) : 0;
    this.fpsFistPivot.position.set(
      -0.22 + punchPhase * 0.16 - bobX * 0.4 - breathX,
      -0.22 + punchPhase * 0.09 + bobY * 0.35 + breathY,
      -0.29 - punchPhase * 0.22
    );
    this.fpsFistPivot.rotation.set(punchPhase * 0.45, -punchPhase * 0.35, -punchPhase * 0.25);
  }

  private triggerCarCrashToBackrooms() {
    this.playMode = 'backrooms';
    this.crashFlashTimer = 0.9;
    this.backroomsSurvivedSec = 0;
    this.backroomsMonsterDist = 42;
    this.fpsViewModelGroup.visible = false;
    this.fpsAiming = false;
    this.fpsAimBlend = 0;
    this.fpsRangeMeters = null;
    this.fpsDragLooking = false;
    this.joystickVec.set(0, 0);

    soundEngine.playCarCrashToBackrooms();
    soundEngine.startBackroomsHum();

    if (this.skyDome) this.skyDome.visible = false;
    if (this.builtCity) this.builtCity.cityGroup.visible = false;
    if (this.creatureManager) this.creatureManager.group.visible = false;
    this.fxGroup.visible = false;
    this.reticleMesh.visible = false;

    this.backroomsSession?.dispose();
    if (this.backroomsSession) {
      this.scene.remove(this.backroomsSession.group);
    }
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.backroomsSession = createBackroomsSession(maxAniso);
    this.scene.add(this.backroomsSession.group);

    this.scene.background = new THREE.Color('#1a170a');
    this.scene.fog = new THREE.FogExp2('#1a170a', 0.072);
    this.keyLight.intensity = 0.08;
    this.hemiLight.intensity = 0.14;
    this.rimLight.intensity = 0.05;
    if (this.bloomPass) this.bloomPass.strength = 0.25;

    this.backroomsFlashlight.visible = true;
    this.backroomsFlashlight.intensity = 18;

    this.fpsPos.copy(this.backroomsSession.playerSpawn);
    this.fpsPos.y = 0;
    this.fpsVelY = 0;
    this.fpsOnGround = true;
    this.fpsYaw = -Math.PI * 0.25;
    this.fpsPitch = 0;
    this.fpsStamina = 100;
    this.emitHudState(true);
  }

  private updateBackroomsMode(dt: number) {
    if (!this.backroomsSession) return;

    if (this.playMode === 'backrooms_dead') {
      this.backroomsDeathTimer -= dt;
      const face = this.backroomsSession.getMonsterFaceTarget();
      this.camera.position.lerp(
        _v1.set(
          face.x + Math.sin(performance.now() * 0.03) * 0.14,
          face.y - 0.18 + Math.cos(performance.now() * 0.04) * 0.1,
          face.z + 0.85
        ),
        Math.min(1, dt * 14)
      );
      this.camera.lookAt(face);
      if (this.backroomsDeathTimer <= 0) {
        this.finishBackroomsDeath();
      }
      return;
    }

    this.backroomsSurvivedSec += dt;
    this.fpsIdleClock += dt;
    const { dirX, dirZ, strafe, moving, sprinting } = this.getMovementAxesInput(dt, 1.62);
    const speed = sprinting ? 9.1 : 6.1;

    this.fpsPos.x += dirX * speed * dt;
    this.fpsPos.z += dirZ * speed * dt;
    this.backroomsSession.resolveWallCollision(this.fpsPos, 0.42);

    if (!this.fpsOnGround) {
      this.fpsVelY -= 16 * dt;
      this.fpsPos.y += this.fpsVelY * dt;
      if (this.fpsPos.y <= 0) {
        this.fpsPos.y = 0;
        this.fpsVelY = 0;
        this.fpsOnGround = true;
      }
    }

    const targetFov = sprinting ? 74.5 : 68;
    if (Math.abs(this.fpsCurrentFov - targetFov) > 0.05) {
      this.fpsCurrentFov = THREE.MathUtils.damp(this.fpsCurrentFov, targetFov, 10, dt);
      this.camera.fov = this.fpsCurrentFov;
      this.camera.updateProjectionMatrix();
    }
    this.fpsStrafeTilt = THREE.MathUtils.damp(this.fpsStrafeTilt, -strafe * 0.025, 10, dt);

    if (moving && this.fpsOnGround) {
      this.fpsWalkClock += dt * (sprinting ? 14 : 9.5);
    }
    const bobY = moving && this.fpsOnGround ? Math.sin(this.fpsWalkClock) * 0.065 : 0;
    const bobX = moving && this.fpsOnGround ? Math.cos(this.fpsWalkClock * 0.5) * 0.045 : 0;

    // Realistic handheld flashlight sway + subtle horror flicker when monster nears
    this.backroomsFlashTarget.position.set(
      bobX * 1.8 + Math.sin(this.fpsIdleClock * 1.9) * 0.08,
      -0.02 + bobY * 1.4 + Math.cos(this.fpsIdleClock * 2.5) * 0.05,
      -8
    );

    this.camera.position.set(this.fpsPos.x, 1.62 + this.fpsPos.y + bobY, this.fpsPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.fpsPitch, this.fpsYaw, this.fpsStrafeTilt);

    const status = this.backroomsSession.update(
      dt,
      this.fpsPos,
      this.backroomsSurvivedSec,
      (prox) => soundEngine.playMonsterFootstep(prox)
    );
    this.backroomsMonsterDist = status.monsterDist;

    // Tense heartbeat screen shake as monster approaches
    if (status.monsterDist < 9) {
      const fear = (1 - status.monsterDist / 9) * 0.08;
      this.camera.position.x += (Math.random() - 0.5) * fear;
      this.camera.position.y += (Math.random() - 0.5) * fear;
    }

    if (status.caughtPlayer) {
      this.playMode = 'backrooms_dead';
      this.backroomsDeathTimer = 2.6;
      this.fpsDragLooking = false;
      this.fpsDragButton = -1;
      this.joystickVec.set(0, 0);
      this.virtualSprint = false;
      for (const k of Object.keys(this.fpsKeys)) {
        this.fpsKeys[k] = false;
      }
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.renderer.domElement.style.cursor = 'default';
      soundEngine.playMonsterJumpscare();
      this.emitHudState(true);
    }
  }

  private cleanupBackroomsToCity() {
    soundEngine.stopBackroomsHum();
    this.backroomsFlashlight.visible = false;
    this.backroomsFlashlight.intensity = 0;

    if (this.backroomsSession) {
      this.scene.remove(this.backroomsSession.group);
      this.backroomsSession.dispose();
      this.backroomsSession = null;
    }

    // IMPORTANT: Switch playMode to 'destruction' BEFORE calling applyAtmosphere(),
    // because applyAtmosphere() early-returns while playMode is 'backrooms' / 'backrooms_dead'.
    this.playMode = 'destruction';
    this.crashFlashTimer = 0;
    this.backroomsSurvivedSec = 0;
    this.backroomsMonsterDist = 99;
    this.fpsDragLooking = false;
    this.fpsDragButton = -1;
    this.fpsVelY = 0;
    this.fpsOnGround = true;
    this.fpsPitch = 0;
    this.fpsYaw = 0;
    this.fpsCurrentFov = 48;
    this.fpsStrafeTilt = 0;
    this.fpsStamina = 100;
    this.fpsMuzzleLight.intensity = 0;
    this.shakeIntensity = 0;
    this.virtualSprint = false;
    this.joystickVec.set(0, 0);
    for (const k of Object.keys(this.fpsKeys)) {
      this.fpsKeys[k] = false;
    }

    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }

    if (this.builtCity) this.builtCity.cityGroup.visible = true;
    if (this.creatureManager) this.creatureManager.group.visible = true;
    this.fxGroup.visible = true;
    this.applyAtmosphere();

    this.camera.near = 0.5;
    this.camera.fov = 48;
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.order = 'XYZ';
    this.camera.rotation.set(0, 0, 0);
    this.camera.updateProjectionMatrix();

    // Immediately snap camera cleanly to aerial view above the city so it never sits inside ground/dark fog
    this.camPresetActive = false;
    this.camera.position.set(62, 48, 72);
    this.controls.target.set(0, 3, 0);
    this.camera.lookAt(0, 3, 0);
    this.controls.enabled = !this.uiPaused;
    this.controls.update();

    this.setInteractionMode(this.interactionMode);
    this.reticleMesh.visible = this.interactionMode === 'attack' && this.hasHoverPoint;
    this.emitStats(true);
    this.emitHudState(true);
  }

  private emitHudState(force = false) {
    if (!this.callbacks.onPlayModeChange) return;
    const now = performance.now();
    if (!force && this.playMode === 'destruction' && now - this.lastHudEmitMs < 500) return;
    if (!force && now - this.lastHudEmitMs < 90) return;
    this.lastHudEmitMs = now;

    this.callbacks.onPlayModeChange({
      playMode: this.playMode,
      fpsWeapon: this.fpsWeapon,
      fpsAiming: this.fpsAiming,
      fpsScopeZoom: this.fpsAiming ? (this.isSniperClassWeapon() ? this.fpsScopeZoom : 1.5) : 1,
      fpsRangeMeters: this.fpsAiming && this.isSniperClassWeapon() ? this.fpsRangeMeters : null,
      zombieCount: this.builtCity?.pedestrianSystem?.getZombieCount() ?? 0,
      gtaHits: this.gtaHits,
      stamina: Math.round(this.fpsStamina),
      monsterDistance: Number(this.backroomsMonsterDist.toFixed(1)),
      backroomsSurvivedSec: Number(this.backroomsSurvivedSec.toFixed(1)),
      crashFlash: this.crashFlashTimer > 0,
    });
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

        if (p.kind === 'grenade_40mm') {
          soundEngine.playGtaRpgExplosion();
          this.applyExplosionDamage(impactPoint, 8.6, 215, 28, '#f97316', true);
          this.spawnFlashCore(impactPoint, 4.8, '#ffedd5', 0.22);
          this.spawnParticles(impactPoint, 20, 0xf97316, 14, 1.8);
          if (impactPoint.y < 2.2) this.addScorchCrater(impactPoint, 5.6);
          this.shakeIntensity = Math.max(this.shakeIntensity, 1.25);
          this.gtaHits += 1;
        } else if (p.kind === 'rpg_rocket') {
          soundEngine.playGtaRpgExplosion();
          this.applyExplosionDamage(impactPoint, 11.5, 290, 34, '#f97316', true);
          this.spawnFlashCore(impactPoint, 6.2, '#fff7ed', 0.24);
          this.spawnParticles(impactPoint, 24, 0xfb923c, 16, 2.0);
          if (impactPoint.y < 2.2) this.addScorchCrater(impactPoint, 7.2);
          this.shakeIntensity = Math.max(this.shakeIntensity, 1.65);
          this.gtaHits += 2;
        } else if (p.kind === 'missile') {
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
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.pow(1 - t, 1.8) * 0.72;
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
      if (this.creatureManager?.damageCreaturesInArea(eq.origin, waveRadius, 120, 14, this.makeCreatureFxContext())) {
        this.emitBattleState(false);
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

  private updateTsunamis(dt: number) {
    if (!this.builtCity) return;
    for (let i = this.tsunamis.length - 1; i >= 0; i--) {
      const ts = this.tsunamis[i];
      ts.age += dt;
      if (ts.age >= ts.duration) {
        this.fxGroup.remove(ts.group);
        this.tsunamis.splice(i, 1);
        continue;
      }
      const speed = 22;
      ts.pos.addScaledVector(ts.dir, speed * dt);
      ts.group.position.copy(ts.pos);
      const t = ts.age / ts.duration;
      const heightFade = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
      ts.group.scale.set(1, Math.max(0.1, heightFade), 1);

      ts.damageTimer -= dt;
      if (ts.damageTimer <= 0) {
        ts.damageTimer = 0.14;
        const hitCenter = new THREE.Vector3(ts.pos.x, 5, ts.pos.z);
        this.applyExplosionDamage(hitCenter, 15, 130, 30, '#0ea5e9', false);
        this.spawnParticles(hitCenter, 8, 0xbae6fd, 13, 2.2);
      }
    }
  }

  private updateAcidClouds(dt: number) {
    if (!this.builtCity) return;
    for (let i = this.acidClouds.length - 1; i >= 0; i--) {
      const ac = this.acidClouds[i];
      ac.age += dt;
      if (ac.age >= ac.duration) {
        this.fxGroup.remove(ac.group);
        this.acidClouds.splice(i, 1);
        continue;
      }
      ac.group.rotation.y += dt * 0.45;
      ac.tickTimer -= dt;
      if (ac.tickTimer <= 0) {
        ac.tickTimer = 0.24;
        for (let d = 0; d < 4; d++) {
          const rx = ac.pos.x + (Math.random() - 0.5) * ac.radius * 1.4;
          const rz = ac.pos.z + (Math.random() - 0.5) * ac.radius * 1.4;
          this.spawnParticles(new THREE.Vector3(rx, 24, rz), 1, 0x84cc16, 14, 1.1);
        }
        const newlyInfected = this.builtCity.pedestrianSystem?.infectNear(ac.pos, ac.radius * 1.1, () => {}) ?? 0;
        if (newlyInfected > 0) this.emitHudState(true);

        for (const b of this.builtCity.buildings) {
          if (b.destroyed) continue;
          const dx = b.center.x - ac.pos.x;
          const dz = b.center.z - ac.pos.z;
          if (dx * dx + dz * dz <= ac.radius * ac.radius) {
            for (const seg of b.segments) {
              if (!seg.destroyed && !seg.infected) {
                this.infectSegment(seg, 0.42 + Math.random() * 0.15);
                break;
              }
            }
          }
        }
        if (this.creatureManager?.damageCreaturesInArea(ac.pos, ac.radius * 0.9, 90, 4, this.makeCreatureFxContext())) {
          this.emitBattleState(false);
        }
      }
    }
  }

  private updateHyperDrills(dt: number) {
    if (!this.builtCity) return;
    for (let i = this.hyperDrills.length - 1; i >= 0; i--) {
      const hd = this.hyperDrills[i];
      hd.age += dt;
      const t = hd.age / hd.duration;
      if (t >= 1) {
        this.fxGroup.remove(hd.group);
        this.hyperDrills.splice(i, 1);
        continue;
      }
      hd.group.rotation.y += dt * 22;
      const lift = t < 0.45 ? THREE.MathUtils.lerp(-22, 4, t / 0.45) : THREE.MathUtils.lerp(4, -22, (t - 0.45) / 0.55);
      hd.group.position.y = lift;
      if (!hd.hitDone && t >= 0.38) {
        hd.hitDone = true;
        this.applyExplosionDamage(new THREE.Vector3(hd.pos.x, 8, hd.pos.z), 13.5, 340, 36, '#f59e0b', true);
        this.spawnParticles(hd.pos, 28, 0xf59e0b, 19, 2.2);
        this.addScorchCrater(hd.pos, 8.5);
        soundEngine.playImpact('hyper_drill');
      }
    }
  }

  private updateNapalmPools(dt: number) {
    if (!this.builtCity) return;
    for (let i = this.napalmPools.length - 1; i >= 0; i--) {
      const np = this.napalmPools[i];
      np.age += dt;
      const t = np.age / np.duration;
      if (t >= 1) {
        this.fxGroup.remove(np.mesh);
        np.mesh.geometry.dispose();
        (np.mesh.material as THREE.Material).dispose();
        this.napalmPools.splice(i, 1);
        continue;
      }
      (np.mesh.material as THREE.MeshBasicMaterial).opacity = 0.62 * (1 - t);
      np.burnTimer -= dt;
      if (np.burnTimer <= 0) {
        np.burnTimer = 0.28;
        this.spawnParticles(np.pos, 2, Math.random() > 0.4 ? 0xf97316 : 0xef4444, 6.5, 1.5);
        this.applyExplosionDamage(np.pos, np.radius, 65, 6, '#dc2626', false);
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
    window.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('blur', this.onPointerUp);
    canvas.removeEventListener('wheel', this.onCanvasWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('contextmenu', this.onContextMenu);

    soundEngine.stopBackroomsHum();
    if (this.backroomsSession) {
      this.scene.remove(this.backroomsSession.group);
      this.backroomsSession.dispose();
      this.backroomsSession = null;
    }

    this.clearCurrentCity();
    this.fpsWeaponDispose?.();
    this.fpsWeaponDispose = null;
    this.daySkyTex?.dispose();
    this.nightSkyTex?.dispose();
    this.skyDome?.geometry.dispose();
    this.skyDomeMat?.dispose();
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
