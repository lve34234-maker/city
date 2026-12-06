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
}

export interface DestructibleBuilding {
  id: string;
  name: string;
  isLandmark: boolean;
  center: THREE.Vector3;
  segments: DestructibleSegment[];
  destroyed: boolean;
}

export interface TrafficCar {
  active: boolean;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCenter: number; // e.g., -48, -24, 0, 24, 48
  laneOffset: number; // +0.7 or -0.7
  speed: number;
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
}
