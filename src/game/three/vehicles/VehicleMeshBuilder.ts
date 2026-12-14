import * as THREE from 'three';
import { SpecialWeaponType, VehicleId, WeaponType } from '../../../types/game';
import { VEHICLES } from '../../../data/vehicles';

export interface VehicleVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  turret: THREE.Object3D | null;
  shieldMesh: THREE.Mesh;
  nitroFlames: THREE.Mesh[];
  paintMaterials: THREE.MeshStandardMaterial[];
  setEquippedWeapon: (weapon: WeaponType | null) => void;
  updateSpecialActivation: (specialType: SpecialWeaponType | null, timer: number) => void;
  updateNameplate: (
    name: string,
    nomorAbsen: string | undefined,
    hp: number,
    maxHp: number,
    armed: boolean,
    isLocalPlayer: boolean
  ) => void;
  setNameplateVisible: (visible: boolean) => void;
  setDamageStage: (hpRatio: number) => void;
  disposeNameplate: () => void;
}

function createExtrudedProfile(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.04
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    steps: 1,
  });
  // Profile drawn in (z, y); extrude extends along +X after rotationY(-PI/2)
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function createWheel(
  radius: number,
  width: number,
  rimColor: number,
  lugCount = 5
): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.9,
    metalness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.28,
    metalness: 0.82,
  });

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 18),
    tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);

  const sidewall = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width + 0.02, 16),
    new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.75, metalness: 0.1 })
  );
  sidewall.rotation.z = Math.PI / 2;
  g.add(sidewall);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width + 0.04, 12),
    rimMat
  );
  rim.rotation.z = Math.PI / 2;
  g.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.08, lugCount + 3),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 })
  );
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  return g;
}

function createPickupWeaponPods(
  steelMat: THREE.Material,
  chromeMat: THREE.Material,
  accentMat: THREE.Material
): {
  mount: THREE.Group;
  pods: Record<WeaponType, THREE.Group>;
} {
  const mount = new THREE.Group();

  // 1. ROCKET LAUNCHER pod
  const rocket_launcher = new THREE.Group();
  const rlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.42, 1.05), steelMat);
  rlHousing.position.y = 0.24;
  rocket_launcher.add(rlHousing);
  const oliveTubeMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.45, metalness: 0.55 });
  const orangeTipMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 1.0,
    roughness: 0.3,
  });
  for (const rx of [-0.26, 0.26]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.25, 10), oliveTubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(rx, 0.28, 0.18);
    rocket_launcher.add(tube);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 8), orangeTipMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(rx, 0.28, 0.88);
    rocket_launcher.add(tip);
  }
  rocket_launcher.visible = false;
  mount.add(rocket_launcher);

  // 2. MISSILE rail pod
  const missile = new THREE.Group();
  const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.9), steelMat);
  railBase.position.y = 0.12;
  missile.add(railBase);
  const missileWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.6 });
  const missileBlueMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  for (const mx of [-0.24, 0.24]) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 1.2, 10), missileWhiteMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(mx, 0.28, 0.15);
    missile.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 10), missileBlueMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(mx, 0.28, 0.88);
    missile.add(nose);
  }
  missile.visible = false;
  mount.add(missile);

  // 3. MACHINE GUN twin rotary pod
  const machine_gun = new THREE.Group();
  const mgBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.24, 10), steelMat);
  mgBase.position.y = 0.12;
  machine_gun.add(mgBase);
  for (const side of [-0.36, 0.36]) {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.62), steelMat);
    receiver.position.set(side, 0.22, 0);
    machine_gun.add(receiver);
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.28), accentMat);
    ammoBox.position.set(side * 1.45, 0.2, -0.05);
    machine_gun.add(ammoBox);
    const mgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.32, 8), chromeMat);
    mgBarrel.rotation.x = Math.PI / 2;
    mgBarrel.position.set(side, 0.22, 0.72);
    machine_gun.add(mgBarrel);
  }
  machine_gun.visible = false;
  mount.add(machine_gun);

  // 4. LAND MINE dispenser rack
  const land_mine = new THREE.Group();
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.95), steelMat);
  rack.position.y = 0.12;
  land_mine.add(rack);
  const mineRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  for (let i = 0; i < 2; i++) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.14, 8), steelMat);
    disc.position.set(i === 0 ? -0.22 : 0.22, 0.24 + i * 0.14, -0.05);
    land_mine.add(disc);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), mineRedMat);
    dot.position.set(i === 0 ? -0.22 : 0.22, 0.32 + i * 0.14, -0.05);
    land_mine.add(dot);
  }
  land_mine.visible = false;
  mount.add(land_mine);

  // 5. ENERGY CANNON plasma rail turret
  const energy_cannon = new THREE.Group();
  const ecBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.3, 0.75), steelMat);
  ecBase.position.y = 0.16;
  energy_cannon.add(ecBase);
  const cyanEnergyMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.7,
    roughness: 0.15,
  });
  for (const side of [-0.22, 0.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 1.38), chromeMat);
    rail.position.set(side, 0.26, 0.56);
    energy_cannon.add(rail);
  }
  for (let r = 0; r < 3; r++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 16), cyanEnergyMat);
    coil.position.set(0, 0.26, 0.35 + r * 0.34);
    energy_cannon.add(coil);
  }
  energy_cannon.visible = false;
  mount.add(energy_cannon);

  return {
    mount,
    pods: {
      rocket_launcher,
      missile,
      machine_gun,
      land_mine,
      energy_cannon,
    },
  };
}

export function buildVehicleModel(
  vehicleId: VehicleId,
  contactShadowTex?: THREE.Texture,
  options?: { enableLod?: boolean }
): VehicleVisualRig {
  const spec = VEHICLES[vehicleId];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  if (!options?.enableLod) {
    root.add(bodyGroup);
  }

  const wheels: THREE.Object3D[] = [];
  const nitroFlames: THREE.Mesh[] = [];
  const paintMaterials: THREE.MeshStandardMaterial[] = [];

  const paintMat = new THREE.MeshStandardMaterial({
    color: spec.primaryColor,
    roughness: 0.3,
    metalness: 0.58,
  });
  paintMaterials.push(paintMat);

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.28,
    metalness: 0.72,
  });
  paintMaterials.push(accentMat);

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: spec.secondaryColor,
    roughness: 0.34,
    metalness: 0.55,
  });
  paintMaterials.push(secondaryMat);

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.85,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.75,
    metalness: 0.25,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.16,
    metalness: 0.94,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.92,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  let weaponMountY = 2.1;
  let weaponMountZ = -0.2;
  let roofHeight = 2.15;

  // Ground contact shadow
  if (contactShadowTex) {
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.physics.radius * 2.35, spec.physics.radius * 2.85),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.58,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.02;
    root.add(shadowPlane);
  }

  if (vehicleId === 'kijang_tempur') {
    // 1. KIJANG TEMPUR — Boxy Indonesian Maroon MPV with Iron Bullbar & Big Off-Road Wheels
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 4.0), darkTrimMat);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    const bodyGeo = createExtrudedProfile(
      [
        [-2.0, 0.65],
        [1.95, 0.65],
        [1.98, 1.18],
        [1.05, 1.32],
        [0.52, 2.02],
        [-1.85, 2.02],
        [-2.0, 1.18],
      ],
      1.86,
      0.05
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.castShadow = true;
    bodyGroup.add(body);

    // Side dark window band & front windshield
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 0.1), glassMat);
    windshield.position.set(0, 1.66, 0.78);
    windshield.rotation.x = -0.58;
    bodyGroup.add(windshield);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.44, 2.15), glassMat);
    sideGlass.position.set(0, 1.68, -0.72);
    bodyGroup.add(sideGlass);

    // Front iron grille + heavy steel bull-bar bumper
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.34, 0.14), steelMat);
    grille.position.set(0, 0.98, 1.98);
    bodyGroup.add(grille);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.42, 0.34), chromeMat);
    frontBumper.position.set(0, 0.68, 2.14);
    frontBumper.castShadow = true;
    bodyGroup.add(frontBumper);

    for (const sx of [-0.52, 0.52]) {
      const bullPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), chromeMat);
      bullPost.position.set(sx, 0.95, 2.18);
      bodyGroup.add(bullPost);
    }
    const bullTopBar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.12, 0.12), chromeMat);
    bullTopBar.position.set(0, 1.18, 2.18);
    bodyGroup.add(bullTopBar);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.34, 0.28), steelMat);
    rearBumper.position.set(0, 0.64, -2.12);
    bodyGroup.add(rearBumper);

    // Roof expedition rack + fog lamps
    for (const sx of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 2.1), steelMat);
      rail.position.set(sx, 2.12, -0.68);
      bodyGroup.add(rail);
    }
    const rackBasket = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.9), darkTrimMat);
    rackBasket.position.set(0, 2.16, -0.68);
    bodyGroup.add(rackBasket);

    for (const fx of [-0.45, 0, 0.45]) {
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10), headlightMat);
      fog.rotation.x = Math.PI / 2;
      fog.position.set(fx, 2.18, 0.32);
      bodyGroup.add(fog);
    }

    // Rear mounted spare tire
    const spare = createWheel(0.48, 0.28, 0xcbd5e1);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.24, -2.16);
    bodyGroup.add(spare);

    // Flared wheel arches + 4 Big Tires
    for (const z of [1.28, -1.24]) {
      for (const side of [-1, 1]) {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.35, 1.15), darkTrimMat);
        arch.position.set(side * 0.96, 0.92, z);
        bodyGroup.add(arch);

        const w = createWheel(0.56, 0.42, 0xd97706);
        w.position.set(side * 1.06, 0.56, z);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.1), headlightMat);
      hl.position.set(sx, 0.98, 2.0);
      bodyGroup.add(hl);
    }

    weaponMountY = 2.2;
    weaponMountZ = -0.5;
    roofHeight = 2.3;
  } else if (vehicleId === 'angkot_thunder') {
    // 2. ANGKOT THUNDER — Colorful Modified Indonesian Minibus with Aero Wing & Blitz Stripes
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.34, 3.6), darkTrimMat);
    chassis.position.set(0, 0.46, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    // Cab-over compact van profile
    const vanGeo = createExtrudedProfile(
      [
        [-1.78, 0.52],
        [1.76, 0.52],
        [1.82, 1.12],
        [1.48, 1.94],
        [-1.68, 1.94],
        [-1.82, 1.12],
      ],
      1.78,
      0.05
    );
    const vanBody = new THREE.Mesh(vanGeo, paintMat);
    vanBody.castShadow = true;
    bodyGroup.add(vanBody);

    // Colorful lower yellow skirt & magenta/crimson racing stripes
    const yellowSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.36, 3.62), accentMat);
    yellowSkirt.position.set(0, 0.72, -0.02);
    bodyGroup.add(yellowSkirt);

    const crimsonStripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 3.55), secondaryMat);
    crimsonStripe.position.set(0, 1.02, -0.04);
    bodyGroup.add(crimsonStripe);

    const emeraldRoofTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.14, 3.1),
      new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.32, metalness: 0.5 })
    );
    emeraldRoofTrim.position.set(0, 1.98, -0.1);
    bodyGroup.add(emeraldRoofTrim);

    // Panoramic front windshield & side windows
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.55, 0.1), glassMat);
    frontGlass.position.set(0, 1.52, 1.62);
    frontGlass.rotation.x = -0.34;
    bodyGroup.add(frontGlass);

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.42, 2.3), glassMat);
    sideWin.position.set(0, 1.56, -0.25);
    bodyGroup.add(sideWin);

    // Iconic Angkot Route Sign Box on roof front
    const signBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.24, 0.26),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      })
    );
    signBox.position.set(0, 2.12, 1.12);
    bodyGroup.add(signBox);

    // Aggressive front combat wedge splitter & rear GT wing
    const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.24, 0.42), steelMat);
    frontSplitter.position.set(0, 0.48, 1.92);
    frontSplitter.rotation.x = 0.2;
    bodyGroup.add(frontSplitter);

    const wingDeck = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.1, 0.45), secondaryMat);
    wingDeck.position.set(0, 2.26, -1.62);
    wingDeck.rotation.x = 0.18;
    bodyGroup.add(wingDeck);
    for (const sx of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.22), steelMat);
      strut.position.set(sx, 2.08, -1.58);
      bodyGroup.add(strut);
    }

    // Dual side exhaust pipes
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.4, 8), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(side * 0.96, 0.48, -0.8);
      bodyGroup.add(pipe);
    }

    // 4 agile street-combat wheels
    for (const z of [1.14, -1.14]) {
      for (const side of [-1, 1]) {
        const w = createWheel(0.46, 0.36, 0xfacc15);
        w.position.set(side * 0.96, 0.46, z);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    for (const sx of [-0.6, 0.6]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headlightMat);
      hl.position.set(sx, 0.95, 1.82);
      bodyGroup.add(hl);
    }

    weaponMountY = 2.06;
    weaponMountZ = -0.15;
    roofHeight = 2.25;
  } else if (vehicleId === 'pikap_garuda') {
    // 3. PIKAP GARUDA — Heavy Steel Pickup Truck with Open Cargo Bed & Steel Bumper
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.42, 4.3), darkTrimMat);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    // Front Crew Cab + Hood
    const cabGeo = createExtrudedProfile(
      [
        [0.05, 0.65],
        [2.05, 0.65],
        [2.08, 1.25],
        [1.15, 1.38],
        [0.75, 2.02],
        [0.05, 2.02],
      ],
      1.96,
      0.05
    );
    const cab = new THREE.Mesh(cabGeo, paintMat);
    cab.castShadow = true;
    bodyGroup.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.54, 0.1), glassMat);
    windshield.position.set(0, 1.66, 0.96);
    windshield.rotation.x = -0.45;
    bodyGroup.add(windshield);

    // Open Cargo Bed (Bak Belakang) with hollow interior
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 2.15), darkTrimMat);
    bedFloor.position.set(0, 0.84, -1.06);
    bedFloor.receiveShadow = true;
    bodyGroup.add(bedFloor);

    for (const sx of [-0.92, 0.92]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 2.18), paintMat);
      sideWall.position.set(sx, 1.18, -1.06);
      sideWall.castShadow = true;
      bodyGroup.add(sideWall);

      const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.05, 8), chromeMat);
      topRail.rotation.x = Math.PI / 2;
      topRail.position.set(sx, 1.56, -1.06);
      bodyGroup.add(topRail);
    }
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.66, 0.16), paintMat);
    tailgate.position.set(0, 1.18, -2.1);
    tailgate.castShadow = true;
    bodyGroup.add(tailgate);

    // Garuda amber & red hood stripes
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.05, 0.95), accentMat);
    hoodStripe.position.set(0, 1.35, 1.56);
    bodyGroup.add(hoodStripe);

    // Tubular sports rollbar behind cab
    const rollArch = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.14), chromeMat);
    rollArch.position.set(0, 2.05, -0.1);
    bodyGroup.add(rollArch);
    for (const sx of [-0.88, 0.88]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 8), chromeMat);
      leg.position.set(sx, 1.72, -0.1);
      bodyGroup.add(leg);
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8), chromeMat);
      brace.rotation.x = 0.75;
      brace.position.set(sx, 1.65, -0.45);
      bodyGroup.add(brace);
    }

    // Heavy reinforced steel front bumper & grille guard
    const steelBumper = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.48, 0.38), steelMat);
    steelBumper.position.set(0, 0.72, 2.22);
    steelBumper.castShadow = true;
    bodyGroup.add(steelBumper);
    const guardBar = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.35, 0.12), accentMat);
    guardBar.position.set(0, 1.05, 2.25);
    bodyGroup.add(guardBar);

    // 4 heavy pickup wheels
    for (const z of [1.35, -1.25]) {
      for (const side of [-1, 1]) {
        const w = createWheel(0.54, 0.44, 0xf59e0b);
        w.position.set(side * 1.06, 0.54, z);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    for (const sx of [-0.7, 0.7]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), headlightMat);
      hl.position.set(sx, 1.06, 2.1);
      bodyGroup.add(hl);
    }

    weaponMountY = 1.1;
    weaponMountZ = -1.05;
    roofHeight = 2.2;
  } else if (vehicleId === 'jeep_rimba') {
    // 4. JEEP RIMBA — High Ground Clearance Off-Road 4x4 with Oversized Tires & Roll Cage
    // High chassis & visible suspension beams
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.36, 3.7), darkTrimMat);
    chassis.position.set(0, 0.88, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    for (const z of [1.22, -1.22]) {
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8), steelMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, 0.62, z);
      bodyGroup.add(axle);
      for (const sx of [-0.72, 0.72]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 8), accentMat);
        strut.position.set(sx, 0.74, z);
        bodyGroup.add(strut);
      }
    }

    // Classic Jeep open-top boxy tub & narrow hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.54, 1.45), paintMat);
    hood.position.set(0, 1.32, 1.15);
    hood.castShadow = true;
    bodyGroup.add(hood);

    const lowerTub = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.62, 2.28), paintMat);
    lowerTub.position.set(0, 1.28, -0.68);
    lowerTub.castShadow = true;
    bodyGroup.add(lowerTub);

    // Tall upright windshield frame
    const windFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.58, 0.14), paintMat);
    windFrame.position.set(0, 1.82, 0.42);
    windFrame.rotation.x = -0.18;
    bodyGroup.add(windFrame);
    const windGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.16), glassMat);
    windGlass.position.set(0, 1.82, 0.42);
    windGlass.rotation.x = -0.18;
    bodyGroup.add(windGlass);

    // Tubular steel roll-cage + bikini canvas top
    for (const sx of [-0.78, 0.78]) {
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.1, 8), steelMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(sx, 2.15, -0.62);
      bodyGroup.add(topBar);
      const rearPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 8), steelMat);
      rearPost.position.set(sx, 1.82, -1.64);
      bodyGroup.add(rearPost);
    }
    const canvasTop = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 1.75), secondaryMat);
    canvasTop.position.set(0, 2.19, -0.55);
    bodyGroup.add(canvasTop);

    // Iconic 7-slot front grille + twin round headlights
    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.12), darkTrimMat);
    frontGrille.position.set(0, 1.32, 1.9);
    bodyGroup.add(frontGrille);
    for (const sx of [-0.48, 0.48]) {
      const roundLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 14), headlightMat);
      roundLamp.rotation.x = Math.PI / 2;
      roundLamp.position.set(sx, 1.34, 1.94);
      bodyGroup.add(roundLamp);
    }

    // Front winch bumper & rear spare tire
    const frontStinger = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.28, 0.34), steelMat);
    frontStinger.position.set(0, 0.96, 2.04);
    bodyGroup.add(frontStinger);

    const snorkel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.92, 8), darkTrimMat);
    snorkel.position.set(0.84, 1.7, 0.65);
    bodyGroup.add(snorkel);

    const spare = createWheel(0.56, 0.36, 0xeab308);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.44, -2.02);
    bodyGroup.add(spare);

    // 4 Oversized Deep-Tread Off-Road Wheels
    for (const z of [1.26, -1.26]) {
      for (const side of [-1, 1]) {
        const w = createWheel(0.64, 0.48, 0xeab308);
        w.position.set(side * 1.12, 0.64, z);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    weaponMountY = 2.25;
    weaponMountZ = -0.55;
    roofHeight = 2.35;
  } else if (vehicleId === 'sedan_pantura') {
    // 5. SEDAN PANTURA — Sleek Low-Slung Aerodynamic Racing Sedan with GT Wing
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.26, 4.15), darkTrimMat);
    chassis.position.set(0, 0.36, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    // Sleek 3-box aerodynamic fastback profile
    const sedanGeo = createExtrudedProfile(
      [
        [-2.08, 0.42],
        [2.05, 0.42],
        [2.1, 0.72],
        [0.95, 0.92],
        [0.25, 1.42],
        [-0.95, 1.42],
        [-1.65, 1.02],
        [-2.08, 0.96],
      ],
      1.86,
      0.05
    );
    const sedanBody = new THREE.Mesh(sedanGeo, paintMat);
    sedanBody.castShadow = true;
    bodyGroup.add(sedanBody);

    // Matte black racing hood/roof stripe + white pinstripes
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 1.25), accentMat);
    hoodStripe.position.set(0, 0.91, 1.48);
    hoodStripe.rotation.x = 0.14;
    bodyGroup.add(hoodStripe);

    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 1.25), accentMat);
    roofStripe.position.set(0, 1.46, -0.35);
    bodyGroup.add(roofStripe);

    // Raked aerodynamic glass canopy
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.56, 0.1), glassMat);
    frontGlass.position.set(0, 1.18, 0.62);
    frontGlass.rotation.x = -0.95;
    bodyGroup.add(frontGlass);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.32, 1.55), glassMat);
    sideGlass.position.set(0, 1.18, -0.45);
    bodyGroup.add(sideGlass);

    // Front carbon splitter + side skirts + hood scoop
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.14, 0.44), accentMat);
    splitter.position.set(0, 0.34, 2.02);
    bodyGroup.add(splitter);

    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.6), secondaryMat);
    scoop.position.set(0, 0.98, 1.32);
    bodyGroup.add(scoop);

    // Large GT rear spoiler wing
    const gtWing = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.08, 0.38), accentMat);
    gtWing.position.set(0, 1.42, -1.94);
    gtWing.rotation.x = 0.14;
    bodyGroup.add(gtWing);
    for (const sx of [-0.6, 0.6]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.24), steelMat);
      pylon.position.set(sx, 1.2, -1.92);
      bodyGroup.add(pylon);
    }

    // 4 low-profile wide sport wheels
    for (const z of [1.28, -1.28]) {
      for (const side of [-1, 1]) {
        const w = createWheel(0.44, 0.38, 0xf8fafc);
        w.position.set(side * 0.98, 0.44, z);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), headlightMat);
      hl.position.set(sx, 0.72, 2.06);
      bodyGroup.add(hl);
    }

    weaponMountY = 1.48;
    weaponMountZ = -0.35;
    roofHeight = 1.68;
  } else {
    // 6. TRUK BADAI — Large Modified Single-Axle Cargo Truck (Truk Engkel) with Steel Ram
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.5, 4.8), darkTrimMat);
    chassis.position.set(0, 0.66, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    // Tall flat-front cab-over truck cabin
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.28, 1.62, 1.65), paintMat);
    cab.position.set(0, 1.66, 1.42);
    cab.castShadow = true;
    bodyGroup.add(cab);

    const cabAccentStripe = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.22, 1.68), accentMat);
    cabAccentStripe.position.set(0, 1.26, 1.42);
    bodyGroup.add(cabAccentStripe);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.16, 0.34), accentMat);
    visor.position.set(0, 2.38, 2.28);
    visor.rotation.x = 0.25;
    bodyGroup.add(visor);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.58, 0.12), glassMat);
    windshield.position.set(0, 1.98, 2.24);
    bodyGroup.add(windshield);

    const grill = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.52, 0.12), chromeMat);
    grill.position.set(0, 1.22, 2.26);
    bodyGroup.add(grill);

    // Heavy armored cargo box/bed behind cab
    const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.38, 2.85), secondaryMat);
    cargoBox.position.set(0, 1.56, -0.95);
    cargoBox.castShadow = true;
    bodyGroup.add(cargoBox);

    const cargoTrim = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.2, 2.9), accentMat);
    cargoTrim.position.set(0, 1.02, -0.95);
    bodyGroup.add(cargoTrim);

    // Armored front battering ram plow
    const ramPlow = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.62, 0.45), steelMat);
    ramPlow.position.set(0, 0.68, 2.48);
    ramPlow.rotation.x = 0.22;
    ramPlow.castShadow = true;
    bodyGroup.add(ramPlow);

    // Twin tall vertical chrome exhaust stacks behind cab
    for (const side of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.95, 10), chromeMat);
      stack.position.set(side * 1.18, 2.15, 0.52);
      bodyGroup.add(stack);

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), steelMat);
      mirror.position.set(side * 1.28, 1.95, 2.05);
      bodyGroup.add(mirror);
    }

    // 6 heavy truck wheels
    for (const z of [1.52, -0.58, -1.78]) {
      for (const side of [-1, 1]) {
        const w = createWheel(0.56, 0.44, 0xf97316);
        w.position.set(side * 1.2, 0.56, z);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    for (const sx of [-0.84, 0.84]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), headlightMat);
      hl.position.set(sx, 1.18, 2.26);
      bodyGroup.add(hl);
    }

    weaponMountY = 2.26;
    weaponMountZ = -0.95;
    roofHeight = 2.65;
  }

  // Dynamic Combat Weapon Hardpoint (Hidden when unarmed at start & showroom)
  const { mount: weaponMount, pods } = createPickupWeaponPods(steelMat, chromeMat, accentMat);
  weaponMount.position.set(0, weaponMountY, weaponMountZ);
  bodyGroup.add(weaponMount);

  const setEquippedWeapon = (weapon: WeaponType | null) => {
    (Object.keys(pods) as WeaponType[]).forEach((key) => {
      pods[key].visible = key === weapon;
    });
  };

  // Rear taillights + nitro flames for all vehicles
  for (const side of [-0.64, 0.64]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), tailMat);
    tl.position.set(side, 0.86, -spec.physics.radius * 0.84);
    bodyGroup.add(tl);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 1.2, 8),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      })
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side * 0.75, 0.54, -spec.physics.radius * 0.98);
    flame.visible = false;
    nitroFlames.push(flame);
    bodyGroup.add(flame);
  }

  // Special Energy Shield / Surge Halo + Ground Activation Wave Ring
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.26,
    wireframe: true,
    depthWrite: false,
  });
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(spec.physics.radius * 1.32, 20, 14),
    shieldMat
  );
  shieldMesh.position.y = 1.2;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  const specialWaveMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const specialWaveRing = new THREE.Mesh(
    new THREE.RingGeometry(spec.physics.radius * 0.85, spec.physics.radius * 1.15, 28),
    specialWaveMat
  );
  specialWaveRing.rotation.x = -Math.PI / 2;
  specialWaveRing.position.y = 0.2;
  specialWaveRing.visible = false;
  root.add(specialWaveRing);

  const updateSpecialActivation = (specialType: SpecialWeaponType | null, timer: number) => {
    if (timer <= 0) {
      specialWaveRing.visible = false;
      bodyGroup.position.y = 0;
      bodyGroup.rotation.x = 0;
      return;
    }

    const p = Math.min(1, timer / 0.85);
    const wave = 1 - p;
    specialWaveRing.visible = true;
    specialWaveRing.scale.setScalar(1 + wave * 3.1);
    specialWaveMat.opacity = p * 0.75;

    if (specialType === 'thunder_blast') {
      specialWaveMat.color.setHex(0x38bdf8);
      bodyGroup.position.y = Math.sin(wave * Math.PI) * 0.45;
      bodyGroup.rotation.x = 0;
    } else if (specialType === 'earthquake_attack') {
      specialWaveMat.color.setHex(0xd97706);
      // Hydraulic hop + slam
      bodyGroup.position.y = Math.sin(wave * Math.PI) * 1.45;
      bodyGroup.rotation.x = Math.sin(wave * Math.PI * 2) * 0.14;
    } else if (specialType === 'sonic_blast') {
      specialWaveMat.color.setHex(0x22d3ee);
      bodyGroup.position.y = 0.18 * p;
      bodyGroup.rotation.x = -0.14 * p; // Nose tilt up from sonic thrust
    } else if (specialType === 'storm_cannon') {
      specialWaveMat.color.setHex(0xa855f7);
      bodyGroup.position.y = 0;
      bodyGroup.rotation.x = -0.18 * Math.sin(p * Math.PI); // Heavy cannon recoil kick
    } else if (specialType === 'garuda_barrage') {
      specialWaveMat.color.setHex(0xf59e0b);
      bodyGroup.position.y = Math.sin(wave * Math.PI * 2) * 0.25;
      bodyGroup.rotation.x = -0.08 * p;
    } else {
      // super_missile
      specialWaveMat.color.setHex(0xef4444);
      bodyGroup.position.y = 0.2 * p;
      bodyGroup.rotation.x = -0.1 * p;
    }
  };

  // Floating Overhead Nameplate + HP Bar (shown in combat)
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 256;
  plateCanvas.height = 76;
  const plateCtx = plateCanvas.getContext('2d')!;
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  const plateMat = new THREE.SpriteMaterial({
    map: plateTex,
    transparent: true,
    depthTest: false,
  });
  const plateSprite = new THREE.Sprite(plateMat);
  plateSprite.position.set(0, roofHeight + 1.15, 0);
  plateSprite.scale.set(4.4, 1.3, 1);
  plateSprite.visible = false;
  root.add(plateSprite);

  let lastPlateKey = '';
  const updateNameplate = (
    name: string,
    nomorAbsen: string | undefined,
    hp: number,
    maxHp: number,
    armed: boolean,
    isLocalPlayer: boolean
  ) => {
    plateSprite.visible = true;
    const roundedHp = Math.max(0, Math.ceil(hp));
    const key = `${name}|${nomorAbsen || ''}|${roundedHp}|${maxHp}|${armed ? 1 : 0}|${isLocalPlayer ? 1 : 0}`;
    if (key === lastPlateKey) return;
    lastPlateKey = key;

    plateCtx.clearRect(0, 0, 256, 76);
    plateCtx.fillStyle = isLocalPlayer ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.82)';
    plateCtx.strokeStyle = isLocalPlayer ? '#f59e0b' : 'rgba(148, 163, 184, 0.5)';
    plateCtx.lineWidth = 2;
    plateCtx.beginPath();
    plateCtx.roundRect(6, 4, 244, 66, 10);
    plateCtx.fill();
    plateCtx.stroke();

    const label = nomorAbsen ? `${name} (#${nomorAbsen})` : name;
    plateCtx.font = 'bold 18px system-ui, sans-serif';
    plateCtx.fillStyle = isLocalPlayer ? '#fde68a' : '#f8fafc';
    plateCtx.textAlign = 'center';
    plateCtx.fillText(label.slice(0, 22), 128, 28);

    const pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    plateCtx.fillStyle = '#1e293b';
    plateCtx.fillRect(22, 38, 180, 14);
    plateCtx.fillStyle = pct > 0.5 ? '#10b981' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    plateCtx.fillRect(22, 38, Math.round(180 * pct), 14);

    plateCtx.fillStyle = armed ? '#f97316' : '#475569';
    plateCtx.beginPath();
    plateCtx.arc(222, 45, 8, 0, Math.PI * 2);
    plateCtx.fill();

    plateCtx.font = 'bold 12px monospace';
    plateCtx.fillStyle = '#ffffff';
    plateCtx.fillText(`${roundedHp}`, 112, 49);

    plateTex.needsUpdate = true;
  };

  const setNameplateVisible = (visible: boolean) => {
    plateSprite.visible = visible;
  };

  // Visual 3D Damage Indicators: Goresan & Penyok (69%-40%) + Hangus Kritis (<20%)
  const scratchMat = new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const scorchMat = new THREE.MeshBasicMaterial({
    color: 0x090d16,
    transparent: true,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const scratchesGroup = new THREE.Group();
  const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 1.3), scratchMat);
  s1.position.set(-0.32, roofHeight * 0.56, 0.95);
  s1.rotation.y = 0.24;
  scratchesGroup.add(s1);
  const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 1.45), scratchMat);
  s2.position.set(spec.physics.radius * 0.46, 0.95, 0.15);
  s2.rotation.x = -0.18;
  scratchesGroup.add(s2);
  const s3 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 1.1), scorchMat);
  s3.position.set(-spec.physics.radius * 0.46, 0.92, -0.35);
  s3.rotation.x = 0.22;
  scratchesGroup.add(s3);
  scratchesGroup.visible = false;
  bodyGroup.add(scratchesGroup);

  let lastDamageStage = 0;
  const setDamageStage = (hpRatio: number) => {
    const stage =
      hpRatio >= 0.7 ? 0 : hpRatio >= 0.4 ? 1 : hpRatio >= 0.2 ? 2 : hpRatio > 0 ? 3 : 4;
    if (stage === lastDamageStage) return;
    lastDamageStage = stage;
    scratchesGroup.visible = stage >= 1;
    const rough = stage === 0 ? 0.3 : stage === 1 ? 0.48 : stage === 2 ? 0.65 : 0.85;
    for (const mat of paintMaterials) {
      mat.roughness = rough;
    }
  };

  if (options?.enableLod) {
    const lod = new THREE.LOD();
    lod.addLevel(bodyGroup, 0);

    // LOD 1 (45m+): Lightweight 4-part chassis + 8-segment shared wheel cylinders
    const medGroup = new THREE.Group();
    const hullLen = spec.physics.radius * 1.95;
    const hullW = spec.physics.radius * 0.92;
    const medHull = new THREE.Mesh(
      new THREE.BoxGeometry(hullW, 0.72, hullLen),
      paintMat
    );
    medHull.position.y = 0.85;
    medGroup.add(medHull);

    const medCabin = new THREE.Mesh(
      new THREE.BoxGeometry(hullW * 0.86, 0.56, hullLen * 0.54),
      glassMat
    );
    medCabin.position.set(0, 1.48, -hullLen * 0.06);
    medGroup.add(medCabin);

    const medBumper = new THREE.Mesh(
      new THREE.BoxGeometry(hullW * 1.04, 0.28, 0.24),
      steelMat
    );
    medBumper.position.set(0, 0.65, hullLen * 0.5);
    medGroup.add(medBumper);

    const medWheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.34, 8);
    medWheelGeo.rotateZ(Math.PI / 2);
    const wz = hullLen * 0.32;
    const wx = hullW * 0.52;
    for (const zPos of [wz, -wz]) {
      for (const xSide of [-wx, wx]) {
        const mw = new THREE.Mesh(medWheelGeo, darkTrimMat);
        mw.position.set(xSide, 0.48, zPos);
        medGroup.add(mw);
      }
    }
    lod.addLevel(medGroup, 45);

    // LOD 2 (105m+): Minimal 2-mesh silhouette for distant combat readability
    const farGroup = new THREE.Group();
    const farBody = new THREE.Mesh(
      new THREE.BoxGeometry(hullW, 1.05, hullLen),
      paintMat
    );
    farBody.position.y = 0.98;
    farGroup.add(farBody);
    const farBase = new THREE.Mesh(
      new THREE.BoxGeometry(hullW * 1.02, 0.38, hullLen * 0.96),
      darkTrimMat
    );
    farBase.position.y = 0.38;
    farGroup.add(farBase);
    lod.addLevel(farGroup, 105);

    root.add(lod);
  }

  const disposeNameplate = () => {
    plateTex.dispose();
    plateMat.dispose();
  };

  return {
    root,
    bodyGroup,
    wheels,
    turret: weaponMount,
    shieldMesh,
    nitroFlames,
    paintMaterials,
    setEquippedWeapon,
    updateSpecialActivation,
    updateNameplate,
    setNameplateVisible,
    setDamageStage,
    disposeNameplate,
  };
}
