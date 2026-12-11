import * as THREE from 'three';
import { TrafficCar, VehicleStyle } from './types';

interface VehicleStyleSpecs {
  length: number;
  width: number;
  hoodY: number;
  roofY: number;
  wheelRadius: number;
  wheelWidth: number;
  frontAxleX: number;
  rearAxleX: number;
  bodyProfile: Array<[number, number]>;
  glassProfile: Array<[number, number]>;
  rearSpoiler?: boolean;
  roofRack?: boolean;
}

const STYLE_SPECS: Record<VehicleStyle, VehicleStyleSpecs> = {
  sedan: {
    length: 1.48,
    width: 0.62,
    hoodY: 0.16,
    roofY: 0.42,
    wheelRadius: 0.14,
    wheelWidth: 0.1,
    frontAxleX: 0.44,
    rearAxleX: -0.44,
    bodyProfile: [
      [-0.72, -0.04],
      [-0.74, 0.11],
      [-0.64, 0.16],
      [-0.45, 0.17],
      [-0.24, 0.4],
      [0.14, 0.41],
      [0.36, 0.19],
      [0.65, 0.14],
      [0.74, 0.06],
      [0.72, -0.05],
      [0.57, -0.05],
      [0.53, 0.08],
      [0.35, 0.08],
      [0.31, -0.06],
      [-0.31, -0.06],
      [-0.35, 0.08],
      [-0.53, 0.08],
      [-0.57, -0.05],
    ],
    glassProfile: [
      [-0.4, 0.18],
      [-0.22, 0.38],
      [0.12, 0.39],
      [0.33, 0.2],
      [0.31, 0.17],
      [-0.38, 0.17],
    ],
  },
  suv: {
    length: 1.52,
    width: 0.66,
    hoodY: 0.21,
    roofY: 0.5,
    wheelRadius: 0.16,
    wheelWidth: 0.11,
    frontAxleX: 0.46,
    rearAxleX: -0.46,
    roofRack: true,
    bodyProfile: [
      [-0.74, -0.03],
      [-0.75, 0.17],
      [-0.68, 0.46],
      [-0.56, 0.5],
      [0.18, 0.5],
      [0.38, 0.22],
      [0.68, 0.18],
      [0.76, 0.08],
      [0.74, -0.04],
      [0.59, -0.04],
      [0.55, 0.1],
      [0.37, 0.1],
      [0.33, -0.05],
      [-0.33, -0.05],
      [-0.37, 0.1],
      [-0.55, 0.1],
      [-0.59, -0.04],
    ],
    glassProfile: [
      [-0.64, 0.22],
      [-0.54, 0.46],
      [0.16, 0.47],
      [0.35, 0.23],
      [0.32, 0.2],
      [-0.62, 0.2],
    ],
  },
  sports: {
    length: 1.5,
    width: 0.64,
    hoodY: 0.11,
    roofY: 0.34,
    wheelRadius: 0.135,
    wheelWidth: 0.11,
    frontAxleX: 0.45,
    rearAxleX: -0.44,
    rearSpoiler: true,
    bodyProfile: [
      [-0.73, -0.05],
      [-0.75, 0.1],
      [-0.56, 0.15],
      [-0.25, 0.33],
      [0.08, 0.34],
      [0.34, 0.15],
      [0.68, 0.08],
      [0.75, 0.02],
      [0.73, -0.06],
      [0.58, -0.06],
      [0.54, 0.07],
      [0.36, 0.07],
      [0.32, -0.06],
      [-0.31, -0.06],
      [-0.35, 0.07],
      [-0.53, 0.07],
      [-0.57, -0.06],
    ],
    glassProfile: [
      [-0.46, 0.16],
      [-0.23, 0.31],
      [0.06, 0.32],
      [0.31, 0.16],
      [0.29, 0.14],
      [-0.44, 0.14],
    ],
  },
  compact: {
    length: 1.28,
    width: 0.58,
    hoodY: 0.16,
    roofY: 0.43,
    wheelRadius: 0.13,
    wheelWidth: 0.095,
    frontAxleX: 0.38,
    rearAxleX: -0.38,
    bodyProfile: [
      [-0.62, -0.04],
      [-0.63, 0.14],
      [-0.53, 0.41],
      [-0.38, 0.44],
      [0.14, 0.44],
      [0.32, 0.19],
      [0.56, 0.14],
      [0.63, 0.06],
      [0.61, -0.05],
      [0.49, -0.05],
      [0.45, 0.07],
      [0.31, 0.07],
      [0.27, -0.05],
      [-0.27, -0.05],
      [-0.31, 0.07],
      [-0.45, 0.07],
      [-0.49, -0.05],
    ],
    glassProfile: [
      [-0.5, 0.19],
      [-0.37, 0.4],
      [0.12, 0.41],
      [0.29, 0.2],
      [0.27, 0.17],
      [-0.48, 0.17],
    ],
  },
  tank: {
    length: 1.92,
    width: 0.92,
    hoodY: 0.24,
    roofY: 0.52,
    wheelRadius: 0.15,
    wheelWidth: 0.16,
    frontAxleX: 0.56,
    rearAxleX: -0.56,
    bodyProfile: [
      [-0.9, 0.0],
      [-0.86, 0.24],
      [0.72, 0.24],
      [0.92, 0.1],
      [0.86, -0.02],
      [-0.86, -0.02],
    ],
    glassProfile: [
      [-0.1, 0.25],
      [0.1, 0.25],
      [0.1, 0.28],
      [-0.1, 0.28],
    ],
  },
  humvee: {
    length: 1.62,
    width: 0.78,
    hoodY: 0.22,
    roofY: 0.52,
    wheelRadius: 0.17,
    wheelWidth: 0.13,
    frontAxleX: 0.52,
    rearAxleX: -0.5,
    bodyProfile: [
      [-0.78, -0.02],
      [-0.78, 0.28],
      [-0.56, 0.48],
      [0.14, 0.48],
      [0.34, 0.25],
      [0.78, 0.22],
      [0.81, 0.08],
      [0.78, -0.04],
      [0.64, -0.04],
      [0.6, 0.1],
      [0.42, 0.1],
      [0.38, -0.04],
      [-0.38, -0.04],
      [-0.42, 0.1],
      [-0.6, 0.1],
      [-0.64, -0.04],
    ],
    glassProfile: [
      [-0.5, 0.27],
      [-0.44, 0.45],
      [0.12, 0.45],
      [0.3, 0.27],
      [0.27, 0.24],
      [-0.48, 0.24],
    ],
  },
};

function makeExtrudedProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 0.025
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.08, width - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.85,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export interface VehicleRigFactory {
  createVehicleMesh: (car: TrafficCar, index: number) => THREE.Group;
}

export function createVehicleRigFactory(
  isNight: boolean,
  isSoftwareGl: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): VehicleRigFactory {
  // Shared materials across all cars
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.35,
    })
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.92,
    })
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.92,
      metalness: 0.06,
    })
  );
  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x272a30,
      roughness: 0.85,
      metalness: 0.1,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isNight ? 0x0f172a : 0x64748b,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.52,
    })
  );
  const headlightBeamMat = isNight
    ? trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfef9c3,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      )
    : null;

  // Shared detail geometries
  const seatGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.15, 0.17));
  const dashGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.44));
  const steeringGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.012, 6, 12));
  const handleGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.018, 0.025));
  const mirrorGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.032, 0.065));
  const grilleGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.075, 0.28));
  const bumperGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.065, 0.56));
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.2, 0.52));
  const seamLineGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.19, 0.56));
  const lightGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.048, 0.11));
  const blinkerGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.032, 0.048));
  const exhaustGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 6));
  exhaustGeo.rotateZ(Math.PI / 2);

  const beamConeGeo = isNight
    ? (() => {
        const g = new THREE.ConeGeometry(0.36, 1.85, 10, 1, true);
        g.rotateZ(-Math.PI / 2);
        g.translate(0.95, 0, 0);
        return trackGeo(g);
      })()
    : null;

  // Cache per-style geometries
  const styleGeoCache = new Map<
    VehicleStyle,
    {
      bodyGeo: THREE.BufferGeometry;
      glassGeo: THREE.BufferGeometry;
      tireGeo: THREE.BufferGeometry;
      rimHubGeo: THREE.BufferGeometry;
      spokeGeo: THREE.BufferGeometry;
      fenderGeo: THREE.BufferGeometry;
      spoilerGeo?: THREE.BufferGeometry;
      rackGeo?: THREE.BufferGeometry;
    }
  >();

  const getStyleGeos = (style: VehicleStyle) => {
    const existing = styleGeoCache.get(style);
    if (existing) return existing;

    const spec = STYLE_SPECS[style];
    const bodyGeo = trackGeo(makeExtrudedProfile(spec.bodyProfile, spec.width * 0.92, 0.03));
    const glassGeo = trackGeo(makeExtrudedProfile(spec.glassProfile, spec.width * 0.84, 0.018));

    const tireGeo = trackGeo(
      new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, spec.wheelWidth, 14)
    );
    tireGeo.rotateX(Math.PI / 2);

    const rimHubGeo = trackGeo(
      new THREE.CylinderGeometry(spec.wheelRadius * 0.62, spec.wheelRadius * 0.62, spec.wheelWidth + 0.012, 12)
    );
    rimHubGeo.rotateX(Math.PI / 2);

    const spokeGeo = trackGeo(
      new THREE.BoxGeometry(spec.wheelRadius * 1.15, 0.022, spec.wheelWidth + 0.022)
    );

    const fenderGeo = trackGeo(
      new THREE.TorusGeometry(spec.wheelRadius + 0.03, 0.028, 6, 12, Math.PI)
    );

    const spoilerGeo = spec.rearSpoiler
      ? trackGeo(new THREE.BoxGeometry(0.11, 0.024, spec.width * 0.88))
      : undefined;
    const rackGeo = spec.roofRack
      ? trackGeo(new THREE.BoxGeometry(0.56, 0.025, 0.035))
      : undefined;

    const bundle = {
      bodyGeo,
      glassGeo,
      tireGeo,
      rimHubGeo,
      spokeGeo,
      fenderGeo,
      spoilerGeo,
      rackGeo,
    };
    styleGeoCache.set(style, bundle);
    return bundle;
  };

  // Paint material cache per hex color so cars with same paint share one clearcoat PBR mat
  const paintMatCache = new Map<number, THREE.MeshPhysicalMaterial>();
  const getPaintMat = (hex: number) => {
    let m = paintMatCache.get(hex);
    if (!m) {
      m = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: hex,
          metalness: 0.62,
          roughness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
        })
      );
      paintMatCache.set(hex, m);
    }
    return m;
  };

  const styles: VehicleStyle[] = ['sedan', 'suv', 'sports', 'compact'];

  const createTankMesh = (car: TrafficCar, root: THREE.Group, verticalOffset: number) => {
    const armorMat = getPaintMat(car.color || 0x4b5332);
    const trackMatDark = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1c1f1a, roughness: 0.88, metalness: 0.25 })
    );
    const chassisPivot = new THREE.Group();
    chassisPivot.position.y = verticalOffset;
    root.add(chassisPivot);

    // Slanted heavy main hull
    const lowerHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.78, 0.24, 0.62)), armorMat);
    lowerHull.position.y = 0.08;
    lowerHull.castShadow = !isSoftwareGl;
    chassisPivot.add(lowerHull);

    const glacis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.16, 0.6)), armorMat);
    glacis.position.set(0.84, 0.12, 0);
    glacis.rotation.z = -0.38;
    chassisPivot.add(glacis);

    // Armored side skirts & heavy continuous tracks
    const wheelSpinMeshes: THREE.Object3D[] = [];
    const roadWheelGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10));
    roadWheelGeo.rotateX(Math.PI / 2);

    [-0.39, 0.39].forEach((tz) => {
      const trackPod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.86, 0.22, 0.18)), trackMatDark);
      trackPod.position.set(0, 0.02, tz);
      trackPod.castShadow = !isSoftwareGl;
      chassisPivot.add(trackPod);

      const skirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.82, 0.13, 0.04)), armorMat);
      skirt.position.set(0, 0.12, tz + (tz > 0 ? 0.095 : -0.095));
      chassisPivot.add(skirt);

      for (let rw = -0.68; rw <= 0.68; rw += 0.34) {
        const wheel = new THREE.Mesh(roadWheelGeo, chromeMat);
        wheel.position.set(rw, -0.02, tz);
        chassisPivot.add(wheel);
        wheelSpinMeshes.push(wheel);
      }
    });

    // Rotating 360-degree armored turret + 120mm smoothbore barrel
    const turretPivot = new THREE.Group();
    turretPivot.position.set(-0.04, 0.26, 0);
    chassisPivot.add(turretPivot);

    const turretHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.22, 0.56)), armorMat);
    turretHull.castShadow = !isSoftwareGl;
    turretPivot.add(turretHull);

    const turretCheek = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.19, 0.48)), armorMat);
    turretCheek.position.set(0.46, 0, 0);
    turretCheek.rotation.z = -0.25;
    turretPivot.add(turretCheek);

    const cupola = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 0.09, 8)), trimMat);
    cupola.position.set(-0.14, 0.15, 0.12);
    turretPivot.add(cupola);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.048, 1.32, 10)), trimMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.96, 0.02, 0);
    turretPivot.add(barrel);

    const boreEvac = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 10)), armorMat);
    boreEvac.rotation.z = Math.PI / 2;
    boreEvac.position.set(0.84, 0.02, 0);
    turretPivot.add(boreEvac);

    // Tactical headlights & rear brake lights
    const headMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfefce8,
        emissive: 0xfef08a,
        emissiveIntensity: isNight ? 2.8 : 0.75,
        roughness: 0.25,
      })
    );
    const tailMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xef4444,
        emissiveIntensity: isNight ? 1.4 : 0.65,
        roughness: 0.3,
      })
    );
    [-0.24, 0.24].forEach((lz) => {
      const hl = new THREE.Mesh(lightGeo, headMat);
      hl.position.set(0.92, 0.16, lz);
      chassisPivot.add(hl);
      const tl = new THREE.Mesh(lightGeo, tailMat);
      tl.position.set(-0.91, 0.15, lz);
      chassisPivot.add(tl);
    });

    car.group = root;
    car.chassisPivot = chassisPivot;
    car.turretPivot = turretPivot;
    car.frontWheelPivots = [];
    car.wheelSpinMeshes = wheelSpinMeshes;
    car.wheelRadius = 0.11;
    car.headMat = headMat;
    car.tailMat = tailMat;
    car.baseSpeed = car.speed;
    car.currentSpeed = car.speed;
    car.prevYaw = car.rot.y;
    car.steerAngle = 0;
    car.pitchAngle = 0;
    car.rollAngle = 0;
    car.braking = false;
    car.brakeTimer = Math.random() * 6;
    car.turnSignalDir = 0;
    return root;
  };

  const createVehicleMesh = (car: TrafficCar, index: number): THREE.Group => {
    const style = car.style ?? styles[index % styles.length];
    car.style = style;
    const spec = STYLE_SPECS[style];
    const root = new THREE.Group();
    root.position.copy(car.pos);
    root.rotation.copy(car.rot);
    const verticalOffset = -0.22 + spec.wheelRadius;

    if (style === 'tank') {
      return createTankMesh(car, root, verticalOffset);
    }

    const geos = getStyleGeos(style);
    const paintMat = getPaintMat(car.color);

    // Offset so tire contact rests at road top (car.pos.y is ~0.24 above road)
    const chassisPivot = new THREE.Group();
    chassisPivot.position.y = verticalOffset;
    root.add(chassisPivot);

    // 1. Curved metallic clearcoat body shell
    const bodyMesh = new THREE.Mesh(geos.bodyGeo, paintMat);
    bodyMesh.castShadow = !isSoftwareGl;
    bodyMesh.receiveShadow = true;
    chassisPivot.add(bodyMesh);

    // 2. Sculpted wheel arch fender flares
    const halfW = spec.width * 0.48;
    [spec.frontAxleX, spec.rearAxleX].forEach((ax) => {
      [-halfW, halfW].forEach((wz) => {
        const fender = new THREE.Mesh(geos.fenderGeo, trimMat);
        fender.position.set(ax, -0.02, wz);
        chassisPivot.add(fender);
      });
    });

    // 3. Interior cabin (seats + dashboard + steering wheel) visible through transparent windows
    const dash = new THREE.Mesh(dashGeo, interiorMat);
    dash.position.set(0.18, 0.19, 0);
    chassisPivot.add(dash);

    const steering = new THREE.Mesh(steeringGeo, trimMat);
    steering.rotation.y = Math.PI / 2;
    steering.rotation.x = 0.35;
    steering.position.set(0.11, 0.23, -0.12);
    chassisPivot.add(steering);

    [-0.13, 0.13].forEach((sz) => {
      const frontSeat = new THREE.Mesh(seatGeo, interiorMat);
      frontSeat.position.set(-0.02, 0.22, sz);
      chassisPivot.add(frontSeat);

      const rearSeat = new THREE.Mesh(seatGeo, interiorMat);
      rearSeat.position.set(-0.24, 0.22, sz);
      chassisPivot.add(rearSeat);
    });

    // 4. Glass canopy & B-pillar separator (front & rear side window division)
    const glassMesh = new THREE.Mesh(geos.glassGeo, glassMat);
    chassisPivot.add(glassMesh);

    const bPillar = new THREE.Mesh(pillarGeo, trimMat);
    bPillar.position.set(-0.08, 0.28, 0);
    chassisPivot.add(bPillar);

    // Door seam divider & handles (4 doors on sedan/suv, 2 on sports/compact)
    const doorSeam = new THREE.Mesh(seamLineGeo, trimMat);
    doorSeam.position.set(-0.08, 0.08, 0);
    chassisPivot.add(doorSeam);

    const handleXs = style === 'sedan' || style === 'suv' ? [0.02, -0.22] : [-0.02];
    handleXs.forEach((hx) => {
      [-spec.width * 0.49, spec.width * 0.49].forEach((hz) => {
        const handle = new THREE.Mesh(handleGeo, chromeMat);
        handle.position.set(hx, 0.12, hz);
        chassisPivot.add(handle);
      });
    });

    // Side mirrors
    [-spec.width * 0.51, spec.width * 0.51].forEach((mz) => {
      const mirror = new THREE.Mesh(mirrorGeo, paintMat);
      mirror.position.set(0.24, 0.21, mz);
      chassisPivot.add(mirror);
    });

    // Front grille + Front/Rear bumpers + Exhaust
    const frontX = spec.length * 0.49;
    const rearX = -spec.length * 0.49;

    const frontBumper = new THREE.Mesh(bumperGeo, trimMat);
    frontBumper.position.set(frontX, 0.01, 0);
    chassisPivot.add(frontBumper);

    const rearBumper = new THREE.Mesh(bumperGeo, trimMat);
    rearBumper.position.set(rearX, 0.01, 0);
    chassisPivot.add(rearBumper);

    const grille = new THREE.Mesh(grilleGeo, trimMat);
    grille.position.set(frontX + 0.01, 0.08, 0);
    chassisPivot.add(grille);

    const exhaust = new THREE.Mesh(exhaustGeo, chromeMat);
    exhaust.position.set(rearX - 0.02, -0.02, 0.16);
    chassisPivot.add(exhaust);

    if (geos.spoilerGeo) {
      const spoiler = new THREE.Mesh(geos.spoilerGeo, trimMat);
      spoiler.position.set(rearX + 0.06, 0.22, 0);
      chassisPivot.add(spoiler);
    }
    if (geos.rackGeo) {
      [-0.2, 0.2].forEach((rz) => {
        const rail = new THREE.Mesh(geos.rackGeo!, trimMat);
        rail.position.set(-0.2, spec.roofY + 0.02, rz);
        chassisPivot.add(rail);
      });
    }

    if (style === 'humvee') {
      // Tactical bullbar + roof gunner ring turret & heavy machine gun
      const bullbar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.16, 0.56)), trimMat);
      bullbar.position.set(frontX + 0.04, 0.12, 0);
      chassisPivot.add(bullbar);

      const turretPivot = new THREE.Group();
      turretPivot.position.set(-0.18, spec.roofY - 0.02, 0);
      chassisPivot.add(turretPivot);

      const ring = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.19, 0.08, 10)), trimMat);
      turretPivot.add(ring);

      const gunShield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.16, 0.24)), paintMat);
      gunShield.position.set(0.16, 0.11, 0);
      turretPivot.add(gunShield);

      const hmgBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.44, 6)), trimMat);
      hmgBarrel.rotation.z = Math.PI / 2;
      hmgBarrel.position.set(0.32, 0.13, 0);
      turretPivot.add(hmgBarrel);

      car.turretPivot = turretPivot;
    }

    // 5. Headlights (emit forward), Taillights (brighten on brake), Turn indicators
    const headMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfefce8,
        emissive: 0xfef08a,
        emissiveIntensity: isNight ? 3.2 : 0.75,
        roughness: 0.2,
      })
    );
    const tailMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xef4444,
        emissiveIntensity: isNight ? 1.4 : 0.65,
        roughness: 0.25,
      })
    );
    const turnLeftMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.15,
        roughness: 0.3,
      })
    );
    const turnRightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.15,
        roughness: 0.3,
      })
    );

    const lightZ = spec.width * 0.31;
    [-lightZ, lightZ].forEach((lz) => {
      const hl = new THREE.Mesh(lightGeo, headMat);
      hl.position.set(frontX, 0.09, lz);
      chassisPivot.add(hl);

      if (isNight && beamConeGeo && headlightBeamMat) {
        const beam = new THREE.Mesh(beamConeGeo, headlightBeamMat);
        beam.position.set(frontX, 0.07, lz);
        chassisPivot.add(beam);
      }

      const tl = new THREE.Mesh(lightGeo, tailMat);
      tl.position.set(rearX, 0.11, lz);
      chassisPivot.add(tl);

      const isRight = lz > 0;
      const tMat = isRight ? turnRightMat : turnLeftMat;
      const fBlink = new THREE.Mesh(blinkerGeo, tMat);
      fBlink.position.set(frontX - 0.02, 0.09, lz * 1.38);
      const rBlink = new THREE.Mesh(blinkerGeo, tMat);
      rBlink.position.set(rearX + 0.02, 0.11, lz * 1.38);
      chassisPivot.add(fBlink, rBlink);
    });

    // 6. Four independent Wheels (rubber tire + multi-spoke alloy wheel rim)
    const frontWheelPivots: THREE.Group[] = [];
    const wheelSpinMeshes: THREE.Object3D[] = [];
    const wheelTrackZ = spec.width * 0.45;

    const buildWheel = (x: number, z: number, isFront: boolean) => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(x, -0.02, z);
      root.add(steerPivot);
      // Adjust Y relative to root ground offset so wheels sit cleanly inside fenders
      steerPivot.position.y = verticalOffset - 0.02;

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      const tire = new THREE.Mesh(geos.tireGeo, rubberMat);
      tire.castShadow = !isSoftwareGl;
      spinGroup.add(tire);

      const rimHub = new THREE.Mesh(geos.rimHubGeo, chromeMat);
      spinGroup.add(rimHub);

      // 5-spoke star pattern (3 crossing spokes angled cleanly)
      for (let sp = 0; sp < 3; sp++) {
        const spoke = new THREE.Mesh(geos.spokeGeo, chromeMat);
        spoke.rotation.z = (sp * Math.PI) / 3;
        spinGroup.add(spoke);
      }

      if (isFront) frontWheelPivots.push(steerPivot);
      wheelSpinMeshes.push(spinGroup);
    };

    buildWheel(spec.frontAxleX, -wheelTrackZ, true);
    buildWheel(spec.frontAxleX, wheelTrackZ, true);
    buildWheel(spec.rearAxleX, -wheelTrackZ, false);
    buildWheel(spec.rearAxleX, wheelTrackZ, false);

    car.group = root;
    car.chassisPivot = chassisPivot;
    car.frontWheelPivots = frontWheelPivots;
    car.wheelSpinMeshes = wheelSpinMeshes;
    car.wheelRadius = spec.wheelRadius;
    car.tailMat = tailMat;
    car.headMat = headMat;
    car.turnLeftMat = turnLeftMat;
    car.turnRightMat = turnRightMat;
    car.baseSpeed = car.speed;
    car.currentSpeed = car.speed;
    car.prevYaw = car.rot.y;
    car.steerAngle = 0;
    car.pitchAngle = 0;
    car.rollAngle = 0;
    car.braking = false;
    car.brakeTimer = Math.random() * 6;
    car.turnSignalDir = 0;

    return root;
  };

  return { createVehicleMesh };
}

/** Smoothly updates car wheel rotation, steering angle, suspension pitch/roll, brake lights, and blinkers */
export function updateVehicleVisuals(
  car: TrafficCar,
  dt: number,
  isNight: boolean,
  timeNowSec: number
) {
  if (!car.group) return;

  car.group.position.copy(car.pos);
  car.group.rotation.copy(car.rot);

  const speed = car.flung ? 0 : car.currentSpeed ?? car.speed;
  const wheelR = car.wheelRadius ?? 0.14;

  // Spin all 4 wheels according to actual linear road speed (positive forward along +X rolls -Z)
  if (car.wheelSpinMeshes && speed > 0.05) {
    const spinDelta = (speed * dt) / wheelR;
    for (const w of car.wheelSpinMeshes) {
      w.rotation.z -= spinDelta;
    }
  }

  // Front wheel steering angle & body roll from yaw rate
  if (car.frontWheelPivots) {
    const steer = car.steerAngle ?? 0;
    for (const fp of car.frontWheelPivots) {
      fp.rotation.y = steer;
    }
  }

  if (car.chassisPivot) {
    // Nose-dive when braking, subtle lift on acceleration, lean opposite corner turn
    car.chassisPivot.rotation.z = THREE.MathUtils.damp(
      car.chassisPivot.rotation.z,
      car.pitchAngle ?? 0,
      9,
      dt
    );
    car.chassisPivot.rotation.x = THREE.MathUtils.damp(
      car.chassisPivot.rotation.x,
      car.rollAngle ?? 0,
      9,
      dt
    );
  }

  if (car.turretPivot && !car.flung) {
    car.turretPivot.rotation.y = Math.sin(timeNowSec * 0.72 + car.pos.x * 0.15) * 0.52;
  }

  if (car.tailMat) {
    const targetEmissive = car.braking ? 3.8 : isNight ? 1.4 : 0.65;
    car.tailMat.emissiveIntensity = THREE.MathUtils.damp(
      car.tailMat.emissiveIntensity,
      targetEmissive,
      12,
      dt
    );
  }

  const blinkOn = Math.floor(timeNowSec * 3.5) % 2 === 0;
  if (car.turnLeftMat) {
    car.turnLeftMat.emissiveIntensity = car.turnSignalDir === 1 && blinkOn ? 3.0 : 0.12;
  }
  if (car.turnRightMat) {
    car.turnRightMat.emissiveIntensity = car.turnSignalDir === -1 && blinkOn ? 3.0 : 0.12;
  }
}
