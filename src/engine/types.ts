import * as THREE from 'three';

export interface DestructibleSegment {
  id: string;
  buildingId: string;
  floorIndex: number; // 0 = ground floor, higher = upper stories
  mesh: THREE.Mesh;
  worldPos: THREE.Vector3;
  halfExtents: THREE.Vector3;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  debrisColor: number;
  materialCloned: boolean;
  tiltAxis: THREE.Vector3;
  basePosition: THREE.Vector3;
  baseRotation: THREE.Euler;
  // Localized structural settling state
  falling: boolean;
  fallVelY: number;
  targetY: number;
  fallTiltSpeed: number;
  fallDirX: number;
  fallDirZ: number;
  smokeTimer: number;
  // Top-down viral/corrosion melting state
  infected?: boolean;
  meltProgress?: number;
  meltSpeed?: number;
  meltSporeTimer?: number;
  initialScaleX?: number;
  initialScaleY?: number;
  initialScaleZ?: number;
  initialPosY?: number;
}

export interface DestructibleBuilding {
  id: string;
  name: string;
  isLandmark: boolean;
  center: THREE.Vector3;
  segments: DestructibleSegment[];
  destroyed: boolean;
}

export type VehicleStyle = 'sedan' | 'suv' | 'sports' | 'compact' | 'tank' | 'humvee';

export interface TrafficCar {
  active: boolean;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCenter: number; // e.g., -48, -24, 0, 24, 48
  laneOffset: number; // +0.7 or -0.7
  speed: number;
  currentSpeed?: number;
  baseSpeed?: number;
  style?: VehicleStyle;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  flung: boolean;
  respawnTimer: number;
  color: number;
  roadPath?: Array<[number, number]>;
  roadSegIdx?: number;
  roadProgress?: number;
  roadDir?: 1 | -1;
  prevYaw?: number;
  steerAngle?: number;
  pitchAngle?: number;
  rollAngle?: number;
  braking?: boolean;
  brakeTimer?: number;
  group?: THREE.Group;
  chassisPivot?: THREE.Group;
  turretPivot?: THREE.Group;
  frontWheelPivots?: THREE.Group[];
  wheelSpinMeshes?: THREE.Object3D[];
  wheelRadius?: number;
  tailMat?: THREE.MeshStandardMaterial;
  headMat?: THREE.MeshStandardMaterial;
  turnLeftMat?: THREE.MeshStandardMaterial;
  turnRightMat?: THREE.MeshStandardMaterial;
  turnSignalDir?: -1 | 0 | 1;
}

export interface PedestrianAgent {
  active: boolean;
  axis: 'x' | 'z';
  dir: 1 | -1;
  roadCenter: number;
  sidewalkOffset: number;
  baseY: number;
  speed: number;
  scale: number;
  phase: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  flung: boolean;
  rotVel: THREE.Vector3;
  rotEuler: THREE.Euler;
  respawnTimer: number;
  roadPath?: Array<[number, number]>;
  roadSegIdx?: number;
  roadProgress?: number;
  roadDir?: 1 | -1;
  skinColor: number;
  hairColor: number;
  topColor: number;
  pantsColor: number;
  zombie?: boolean;
  hp?: number;
  biteCooldown?: number;
  wanderAngle?: number;
}

