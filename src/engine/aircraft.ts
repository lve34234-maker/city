import * as THREE from 'three';
import { KoreaCitySpec } from '../types/city';

export type CityZoneKind = 'civilian' | 'airport' | 'military';
export type AircraftKind = 'airliner' | 'fighter';

export interface AircraftUnit {
  id: string;
  kind: AircraftKind;
  group: THREE.Group;
  hitbox: THREE.Mesh;
  beaconLights: THREE.MeshStandardMaterial[];
  afterburnerGlows: THREE.MeshBasicMaterial[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  respawnTimer: number;
  orbitRadius: number;
  orbitCenterX: number;
  orbitCenterZ: number;
  altitudeBase: number;
  angularSpeed: number;
  angle: number;
  flightMode: 'orbit' | 'runway';
  runwayHeading: number;
  runwayProgress: number;
  speed: number;
}

export interface AircraftPatrolSystem {
  zoneKind: CityZoneKind;
  group: THREE.Group;
  units: AircraftUnit[];
  getHitMeshes: () => THREE.Object3D[];
  damageAtPoint: (
    point: THREE.Vector3,
    radius: number,
    damage: number,
    onDestroy: (pos: THREE.Vector3, kind: AircraftKind) => void
  ) => number;
  update: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

export function detectCityZoneKind(
  city: KoreaCitySpec,
  geoZoneKind?: CityZoneKind
): CityZoneKind {
  if (geoZoneKind === 'military') return 'military';

  const combined = [
    city.id,
    city.name,
    city.englishName,
    city.districtName || '',
    city.description || '',
    ...city.landmarks.map((l) => `${l.type} ${l.name}`),
  ]
    .join(' ')
    .toLowerCase();

  const militaryPatterns = [
    '군사',
    '기지',
    '사령부',
    '캠프',
    '험프리스',
    '오산공군',
    '계룡대',
    '진해군항',
    '해군기지',
    '공군기지',
    '육군',
    '비무장',
    'military',
    'airbase',
    'air base',
    'humphreys',
    'pentagon',
    'fort ',
    'naval base',
  ];
  if (militaryPatterns.some((kw) => combined.includes(kw))) {
    return 'military';
  }

  if (geoZoneKind === 'airport') return 'airport';

  const airportPatterns = [
    '공항',
    'jeju_airport',
    'airport',
    'incheon_intl',
    'gimpo',
    'haneda',
    'narita',
    'heathrow',
    'changi',
  ];
  if (airportPatterns.some((kw) => combined.includes(kw))) {
    return 'airport';
  }

  return 'civilian';
}

function createCommercialAirlinerRig(
  isNight: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
) {
  const root = new THREE.Group();
  const whitePaint = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.35 })
  );
  const navyPaint = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.3 })
  );
  const wingMetal = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.65 })
  );
  const darkMetal = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.55 })
  );
  const cockpitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: isNight ? 0x38bdf8 : 0x000000,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.7,
    })
  );
  const beaconRed = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.6 })
  );
  const beaconGreen = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.6 })
  );
  const intakeGlow = trackMat(new THREE.MeshBasicMaterial({ color: 0xbae6fd }));

  // Sleek fuselage (+Z forward)
  const fuselage = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.42, 4.9, 12)), whitePaint);
  fuselage.rotation.x = Math.PI / 2;
  root.add(fuselage);

  const bellyStripe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.465, 0.43, 4.3, 12)), navyPaint);
  bellyStripe.rotation.x = Math.PI / 2;
  bellyStripe.scale.set(1.01, 1.0, 0.42);
  bellyStripe.position.y = -0.14;
  root.add(bellyStripe);

  const noseCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.45, 1.25, 12)), whitePaint);
  noseCone.rotation.x = Math.PI / 2;
  noseCone.position.z = 3.05;
  root.add(noseCone);

  const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.22, 0.55)), cockpitMat);
  cockpit.position.set(0, 0.25, 2.35);
  root.add(cockpit);

  const tailCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.41, 1.4, 10)), whitePaint);
  tailCone.rotation.x = -Math.PI / 2;
  tailCone.position.z = -3.1;
  root.add(tailCone);

  // Swept main wings
  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.09, 1.15)), wingMetal);
    wing.position.set(side * 1.72, -0.06, -0.1);
    wing.rotation.y = -side * 0.34;
    wing.rotation.z = side * 0.05;
    root.add(wing);

    const winglet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.48, 0.42)), navyPaint);
    winglet.position.set(side * 3.22, 0.22, -0.62);
    winglet.rotation.z = -side * 0.25;
    root.add(winglet);

    // Underwing turbofan jet engine
    const nac = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.22, 1.02, 10)), whitePaint);
    nac.rotation.x = Math.PI / 2;
    nac.position.set(side * 1.38, -0.34, 0.28);
    root.add(nac);

    const fanCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 10)), darkMetal);
    fanCore.rotation.x = Math.PI / 2;
    fanCore.position.set(side * 1.38, -0.34, 0.8);
    root.add(fanCore);

    // Nav lights
    const navMat = side < 0 ? beaconRed : beaconGreen;
    const nav = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 6, 6)), navMat);
    nav.position.set(side * 3.24, 0.44, -0.65);
    root.add(nav);
  });

  // Vertical stabilizer + horizontal tailplanes
  const vTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 1.45, 1.05)), navyPaint);
  vTail.position.set(0, 0.86, -2.55);
  vTail.rotation.x = -0.38;
  root.add(vTail);

  const hTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 0.08, 0.62)), wingMetal);
  hTail.position.set(0, 0.12, -2.7);
  root.add(hTail);

  const hitbox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.6, 1.6, 6.2)),
    trackMat(new THREE.MeshBasicMaterial({ visible: false }))
  );
  root.add(hitbox);

  return {
    root,
    hitbox,
    beaconLights: [beaconRed, beaconGreen],
    afterburnerGlows: [intakeGlow],
  };
}

function createFighterJetRig(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
) {
  const root = new THREE.Group();
  const stealthBodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.68 })
  );
  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.72 })
  );
  const canopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.4,
      roughness: 0.12,
      metalness: 0.85,
    })
  );
  const navRed = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 })
  );
  const afterburnerMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.88 })
  );

  // Fuselage (+Z forward)
  const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.36, 3.6)), stealthBodyMat);
  root.add(hull);

  const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.4, 1.55, 6)), darkTrimMat);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1.0, 0.58, 1.0);
  nose.position.z = 2.55;
  root.add(nose);

  const canopy = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 10, 8)), canopyMat);
  canopy.scale.set(0.75, 0.65, 2.35);
  canopy.position.set(0, 0.24, 1.15);
  root.add(canopy);

  // Swept delta wings + wingtip missile rails
  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.07, 1.45)), stealthBodyMat);
    wing.position.set(side * 1.18, -0.02, -0.35);
    wing.rotation.y = -side * 0.48;
    root.add(wing);

    const missile = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.05, 6)), darkTrimMat);
    missile.rotation.x = Math.PI / 2;
    missile.position.set(side * 2.1, -0.04, -0.75);
    root.add(missile);

    // Twin outward-canted vertical stabilizers (F-22 / KF-21 silhouette)
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.88, 0.85)), stealthBodyMat);
    fin.position.set(side * 0.46, 0.44, -1.45);
    fin.rotation.z = -side * 0.34;
    fin.rotation.x = -0.32;
    root.add(fin);

    // Twin jet nozzles + glowing afterburners
    const nozzle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.14, 0.42, 8)), darkTrimMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(side * 0.24, -0.02, -1.96);
    root.add(nozzle);

    const flame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.13, 1.15, 8)), afterburnerMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side * 0.24, -0.02, -2.7);
    root.add(flame);

    const tipLight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 6, 6)), navRed);
    tipLight.position.set(side * 2.15, 0.02, -0.95);
    root.add(tipLight);
  });

  const hitbox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.4, 1.4, 5.0)),
    trackMat(new THREE.MeshBasicMaterial({ visible: false }))
  );
  root.add(hitbox);

  return {
    root,
    hitbox,
    beaconLights: [navRed],
    afterburnerGlows: [afterburnerMat],
  };
}

export function createAircraftPatrolSystem(
  zoneKind: CityZoneKind,
  isNight: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): AircraftPatrolSystem {
  const group = new THREE.Group();
  group.name = `aircraft_patrol_${zoneKind}`;
  const units: AircraftUnit[] = [];

  if (zoneKind === 'civilian') {
    return {
      zoneKind,
      group,
      units,
      getHitMeshes: () => [],
      damageAtPoint: () => 0,
      update: () => {},
      dispose: () => {},
    };
  }

  const count = 5;
  const kind: AircraftKind = zoneKind === 'military' ? 'fighter' : 'airliner';

  for (let i = 0; i < count; i++) {
    const rig =
      kind === 'airliner'
        ? createCommercialAirlinerRig(isNight, trackGeo, trackMat)
        : createFighterJetRig(trackGeo, trackMat);

    const isRunwayPattern = kind === 'airliner' && i < 2;
    const orbitRadius = kind === 'fighter' ? 28 + (i % 3) * 14 : 38 + (i % 3) * 12;
    const altitudeBase = kind === 'fighter' ? 18 + (i % 3) * 5.5 : 26 + (i % 3) * 5.5;
    const speed = kind === 'fighter' ? 26 + (i % 3) * 4.5 : 15.5 + (i % 2) * 3.0;
    const angularSpeed = (speed / orbitRadius) * (i % 2 === 0 ? 1 : -1);
    const angle = (i / count) * Math.PI * 2;

    const unit: AircraftUnit = {
      id: `aircraft_${kind}_${i}`,
      kind,
      group: rig.root,
      hitbox: rig.hitbox,
      beaconLights: rig.beaconLights,
      afterburnerGlows: rig.afterburnerGlows,
      pos: new THREE.Vector3(Math.cos(angle) * orbitRadius, altitudeBase, Math.sin(angle) * orbitRadius),
      vel: new THREE.Vector3(),
      hp: kind === 'fighter' ? 120 : 180,
      maxHp: kind === 'fighter' ? 120 : 180,
      destroyed: false,
      respawnTimer: 0,
      orbitRadius,
      orbitCenterX: i % 2 === 0 ? 6 : -6,
      orbitCenterZ: i % 3 === 0 ? -8 : 8,
      altitudeBase,
      angularSpeed,
      angle,
      flightMode: isRunwayPattern ? 'runway' : 'orbit',
      runwayHeading: i === 0 ? 0.35 : -0.45,
      runwayProgress: i * 0.45,
      speed,
    };
    rig.hitbox.userData.aircraftId = unit.id;
    rig.root.position.copy(unit.pos);
    group.add(rig.root);
    units.push(unit);
  }

  const update = (dt: number, elapsedSec: number) => {
    const blinkOn = Math.floor(elapsedSec * 2.8) % 2 === 0;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.destroyed) {
        u.respawnTimer -= dt;
        if (u.respawnTimer <= 0) {
          u.destroyed = false;
          u.hp = u.maxHp;
          u.group.visible = true;
          u.runwayProgress = 0;
        }
        continue;
      }

      if (u.flightMode === 'runway') {
        // Commercial airliners perform realistic low-pass takeoffs & landings over the airport!
        u.runwayProgress = (u.runwayProgress + dt * 0.085) % 1;
        const t = u.runwayProgress;
        const along = (t - 0.5) * 165;
        // Touch-and-go / climb curve: lowest near center runway (y=6.5), climbing high at both ends (y=36)
        const altitude = 6.8 + Math.pow((t - 0.5) * 2, 2) * 29;
        const hx = Math.sin(u.runwayHeading);
        const hz = Math.cos(u.runwayHeading);
        const px = hx * along + (i % 2 === 0 ? 4 : -4);
        const pz = hz * along;
        u.pos.set(px, altitude, pz);

        const slope = (t - 0.5) * 1.15;
        u.group.position.copy(u.pos);
        u.group.rotation.set(-Math.atan(slope * 0.45), u.runwayHeading, 0);
      } else {
        const prevX = u.pos.x;
        const prevY = u.pos.y;
        const prevZ = u.pos.z;
        u.angle += u.angularSpeed * dt;
        const nx = u.orbitCenterX + Math.cos(u.angle) * u.orbitRadius;
        const nz = u.orbitCenterZ + Math.sin(u.angle) * u.orbitRadius;
        const ny = u.altitudeBase + Math.sin(u.angle * 2 + i) * (u.kind === 'fighter' ? 4.2 : 2.0);
        u.pos.set(nx, ny, nz);

        const dx = nx - prevX;
        const dy = ny - prevY;
        const dz = nz - prevZ;
        u.vel.set(dx / Math.max(0.001, dt), dy / Math.max(0.001, dt), dz / Math.max(0.001, dt));

        const yaw = Math.atan2(dx, dz);
        const bank = (u.angularSpeed > 0 ? -1 : 1) * (u.kind === 'fighter' ? 0.58 : 0.24);
        const pitch = -Math.atan2(dy, Math.max(0.01, Math.hypot(dx, dz)));

        u.group.position.copy(u.pos);
        u.group.rotation.order = 'YXZ';
        u.group.rotation.set(pitch, yaw, bank);
      }

      for (const bm of u.beaconLights) {
        bm.emissiveIntensity = blinkOn ? 3.2 : 0.4;
      }
      for (const am of u.afterburnerGlows) {
        am.opacity = 0.72 + Math.sin(elapsedSec * 24 + i * 2.1) * 0.24;
      }
    }
  };

  const getHitMeshes = (): THREE.Object3D[] =>
    units.filter((u) => !u.destroyed).map((u) => u.hitbox);

  const damageAtPoint = (
    point: THREE.Vector3,
    radius: number,
    damage: number,
    onDestroy: (pos: THREE.Vector3, aircraftKind: AircraftKind) => void
  ): number => {
    let hits = 0;
    for (const u of units) {
      if (u.destroyed) continue;
      if (u.pos.distanceTo(point) <= radius + 3.8) {
        u.hp -= damage;
        hits++;
        if (u.hp <= 0) {
          u.destroyed = true;
          u.respawnTimer = 11.0;
          u.group.visible = false;
          onDestroy(u.pos.clone(), u.kind);
        }
      }
    }
    return hits;
  };

  const dispose = () => {
    // Geometries & materials are registered via trackGeo / trackMat on the parent city builder
  };

  return {
    zoneKind,
    group,
    units,
    getHitMeshes,
    damageAtPoint,
    update,
    dispose,
  };
}
