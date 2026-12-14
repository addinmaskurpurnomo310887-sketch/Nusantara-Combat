import * as THREE from 'three';
import { ArenaObstacle, ArenaSpec } from '../../../types/game';
import {
  createAsphaltRoadTexture,
  createBambooWoodTexture,
  createHazardStripeTexture,
  createIndonesianBillboardTexture,
  createOfficeGlassFacadeTexture,
  createParkingLotTexture,
  createRukoFacadeTexture,
  createUrbanPavementTexture,
} from '../materials';
import { buildCommonCoverObstacle, isCommonCoverKind } from './CoverObstacleBuilder';

export interface KotaMetropolitanBuildExtras {
  destructibleMeshes: Map<string, THREE.Group>;
}

export function buildKotaMetropolitanEnvironment(
  spec: ArenaSpec,
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): KotaMetropolitanBuildExtras {
  const destructibleMeshes = new Map<string, THREE.Group>();

  // 1. Procedural Urban Textures (SRGBColorSpace + maxAnisotropy)
  const pavementTex = createUrbanPavementTexture(maxAnisotropy, 32);
  const roadTexNS = createAsphaltRoadTexture(maxAnisotropy, 1, 20);
  const roadTexEW = createAsphaltRoadTexture(maxAnisotropy, 1, 20);
  const flyoverTexEW = createAsphaltRoadTexture(maxAnisotropy, 1, 8);
  const flyoverTexNS = createAsphaltRoadTexture(maxAnisotropy, 1, 4);
  const parkingTex = createParkingLotTexture(maxAnisotropy);
  const hazardTex = createHazardStripeTexture(maxAnisotropy);
  const woodTex = createBambooWoodTexture('#8b5a2b', maxAnisotropy);

  disposables.push(
    pavementTex,
    roadTexNS,
    roadTexEW,
    flyoverTexEW,
    flyoverTexNS,
    parkingTex,
    hazardTex,
    woodTex
  );

  // 2. Vast Metropolitan Concrete Ground (no floating edge void)
  const groundGeo = new THREE.CircleGeometry(spec.radius * 3.1, 64);
  const groundMat = new THREE.MeshStandardMaterial({
    map: pavementTex,
    roughness: 0.88,
    metalness: 0.06,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  // Playable Perimeter Boundary Line (amber-gold urban road border)
  const ringGeo = new THREE.RingGeometry(spec.radius - 1.15, spec.radius + 1.15, 72);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.25,
    roughness: 0.5,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.03;
  group.add(ringMesh);
  disposables.push(ringGeo, ringMat);

  // 3. Distant Metropolitan Skyline Towers (InstancedMesh outside arena perimeter)
  const skyCount = 30;
  const skyGeo = new THREE.BoxGeometry(1, 1, 1);
  const skyTex = createOfficeGlassFacadeTexture('#1e293b', maxAnisotropy);
  const skyMat = new THREE.MeshStandardMaterial({
    map: skyTex,
    roughness: 0.35,
    metalness: 0.55,
  });
  const skylineInst = new THREE.InstancedMesh(skyGeo, skyMat, skyCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < skyCount; i++) {
    const a = (i / skyCount) * Math.PI * 2;
    const dist = spec.radius + 48 + (i % 4) * 18;
    const w = 16 + (i % 3) * 6;
    const d = 16 + ((i + 1) % 3) * 5;
    const h = 34 + (i % 5) * 14;
    dummy.position.set(Math.cos(a) * dist, h * 0.5, Math.sin(a) * dist);
    dummy.rotation.set(0, a + (i % 2) * 0.2, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    skylineInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.58 + (i % 3) * 0.03, 0.22, 0.45 + (i % 4) * 0.08);
    skylineInst.setColorAt(i, tint);
  }
  skylineInst.computeBoundingSphere();
  if (skylineInst.instanceColor) skylineInst.instanceColor.needsUpdate = true;
  group.add(skylineInst);
  disposables.push(skyGeo, skyTex, skyMat);

  // 4. Jalan Raya Utama, Lingkar Kota & Gang Perkotaan
  const roadMatNS = new THREE.MeshStandardMaterial({
    map: roadTexNS,
    roughness: 0.82,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const roadMatEW = new THREE.MeshStandardMaterial({
    map: roadTexEW,
    roughness: 0.82,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const darkAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2f3540,
    roughness: 0.85,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  disposables.push(roadMatNS, roadMatEW, darkAsphaltMat);

  const addRoad = (
    x: number,
    z: number,
    w: number,
    l: number,
    y: number,
    rotZ: number,
    mat: THREE.Material
  ) => {
    const geo = new THREE.PlaneGeometry(w, l);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotZ;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    disposables.push(geo);
  };

  // Main Boulevards (Jalan Raya Sudirman-Paluhombo)
  addRoad(0, 0, 18, 256, 0.055, 0, roadMatNS);
  addRoad(0, 0, 18, 256, 0.06, Math.PI / 2, roadMatEW);
  // Central ground intersection patch
  addRoad(0, 0, 19, 19, 0.066, 0, darkAsphaltMat);

  // Outer Ring Avenues (Jalan Lingkar Kota at ±100m)
  addRoad(-100, 0, 14, 214, 0.052, 0, roadMatNS);
  addRoad(100, 0, 14, 214, 0.052, 0, roadMatNS);
  addRoad(0, -100, 14, 214, 0.054, Math.PI / 2, roadMatEW);
  addRoad(0, 100, 14, 214, 0.054, Math.PI / 2, roadMatEW);

  // Secondary Urban Streets & Gang Perkotaan inside quadrants
  addRoad(-52, -52, 11, 86, 0.048, 0, darkAsphaltMat);
  addRoad(-52, -52, 86, 11, 0.049, 0, darkAsphaltMat);
  addRoad(54, 54, 11, 84, 0.048, 0, darkAsphaltMat);
  addRoad(54, 54, 84, 11, 0.049, 0, darkAsphaltMat);
  addRoad(34, -44, 44, 10, 0.049, 0, darkAsphaltMat);
  addRoad(-44, 46, 72, 11, 0.049, 0, darkAsphaltMat);

  // Zebra Crossings near center intersection
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const zebraGeo = new THREE.PlaneGeometry(1.1, 3.6);
  disposables.push(zebraMat, zebraGeo);
  for (const offset of [-13, 13]) {
    for (let s = -6; s <= 6; s += 2.4) {
      const zm1 = new THREE.Mesh(zebraGeo, zebraMat);
      zm1.rotation.x = -Math.PI / 2;
      zm1.position.set(s, 0.072, offset);
      group.add(zm1);

      const zm2 = new THREE.Mesh(zebraGeo, zebraMat);
      zm2.rotation.x = -Math.PI / 2;
      zm2.rotation.z = Math.PI / 2;
      zm2.position.set(offset, 0.072, s);
      group.add(zm2);
    }
  }

  // 5. Area Parkir Kota (NE Quadrant x: 70, z: -56)
  const parkingMat = new THREE.MeshStandardMaterial({
    map: parkingTex,
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const parkingGeo = new THREE.PlaneGeometry(36, 52);
  const parkingMesh = new THREE.Mesh(parkingGeo, parkingMat);
  parkingMesh.rotation.x = -Math.PI / 2;
  parkingMesh.position.set(70, 0.058, -56);
  parkingMesh.receiveShadow = true;
  group.add(parkingMesh);
  disposables.push(parkingMat, parkingGeo);

  // Area Parkir Pylon Sign ("AREA PARKIR UMUM")
  const parkSignTex = createIndonesianBillboardTexture(
    'P  AREA PARKIR',
    'KOTA METROPOLITAN · GRATIS',
    '#0f172a',
    '#0284c7',
    maxAnisotropy
  );
  disposables.push(parkSignTex);
  const parkPoleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
  const parkSignMat = new THREE.MeshStandardMaterial({ map: parkSignTex, roughness: 0.4 });
  disposables.push(parkPoleMat, parkSignMat);
  const parkPole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 6.2, 8), parkPoleMat);
  parkPole.position.set(52.5, 3.1, -29);
  const parkBoard = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 0.28), parkSignMat);
  parkBoard.position.set(52.5, 5.8, -29);
  group.add(parkPole, parkBoard);

  // Decorative parked compact cars along far eastern parking perimeter (x = 89, clear of driving area)
  const parkedGeo = new THREE.BoxGeometry(2.1, 1.35, 4.1);
  const parkedMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.45 });
  const parkedInst = new THREE.InstancedMesh(parkedGeo, parkedMat, 5);
  const parkedColors = [0xe11d48, 0x0284c7, 0xf59e0b, 0x10b981, 0xe2e8f0];
  for (let i = 0; i < 5; i++) {
    dummy.position.set(89.5, 0.68, -74 + i * 8);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    parkedInst.setMatrixAt(i, dummy.matrix);
    tint.setHex(parkedColors[i % parkedColors.length]);
    parkedInst.setColorAt(i, tint);
  }
  parkedInst.computeBoundingSphere();
  if (parkedInst.instanceColor) parkedInst.instanceColor.needsUpdate = true;
  group.add(parkedInst);
  disposables.push(parkedGeo, parkedMat);

  // 6. Jalan Layang Simpang Susun (Multi-Level Overpass Deck at y = 6.2m)
  buildJalanLayang(spec, group, flyoverTexEW, flyoverTexNS, maxAnisotropy, disposables);

  // 7. Urban Buildings, Pertokoan, SPBU, Terminal & Limited Destructibles
  const sharedUrbanMats = createSharedUrbanMaterials(hazardTex, woodTex, maxAnisotropy, disposables);
  for (const obs of spec.obstacles) {
    const built = isCommonCoverKind(obs.kind)
      ? buildCommonCoverObstacle(obs, 0, maxAnisotropy, disposables)
      : buildUrbanObstacle(obs, sharedUrbanMats, maxAnisotropy, disposables);
    group.add(built);
    if (obs.destructible) {
      destructibleMeshes.set(obs.id, built);
    }
  }

  // 8. Lampu Lalu Lintas (Traffic Lights at 6 Intersections)
  buildTrafficLights(group, disposables);

  // 9. Papan Reklame Berbahasa Indonesia (5 Roadside Billboards)
  buildIndonesianBillboards(group, maxAnisotropy, disposables);

  // 10. Urban Trees & Streetlights (InstancedMesh for smooth mid-range Android FPS)
  buildUrbanTreesAndLamps(spec, group, disposables);

  return { destructibleMeshes };
}

function buildJalanLayang(
  spec: ArenaSpec,
  group: THREE.Group,
  flyoverTexEW: THREE.CanvasTexture,
  flyoverTexNS: THREE.CanvasTexture,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): void {
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.82,
    metalness: 0.08,
  });
  const girderMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.72,
    metalness: 0.22,
  });
  const parapetMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.75,
    metalness: 0.12,
  });
  const deckMatEW = new THREE.MeshStandardMaterial({
    map: flyoverTexEW,
    roughness: 0.82,
    metalness: 0.08,
  });
  const deckMatNS = new THREE.MeshStandardMaterial({
    map: flyoverTexNS,
    roughness: 0.82,
    metalness: 0.08,
  });
  const juncDeckMat = new THREE.MeshStandardMaterial({
    color: 0x333842,
    roughness: 0.85,
  });
  disposables.push(concreteMat, girderMat, parapetMat, deckMatEW, deckMatNS, juncDeckMat);

  const deckH = 6.2;

  // Main E-W Overpass Span (x ∈ [-51, 51], z ∈ [-7.25, 7.25])
  const ewSlab = new THREE.Mesh(new THREE.BoxGeometry(102, 0.75, 14.5), concreteMat);
  ewSlab.position.set(0, deckH - 0.375, 0);
  ewSlab.castShadow = true;
  ewSlab.receiveShadow = true;
  group.add(ewSlab);

  const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 102), deckMatEW);
  ewRoad.rotation.x = -Math.PI / 2;
  ewRoad.rotation.z = Math.PI / 2;
  ewRoad.position.set(0, deckH + 0.02, 0);
  ewRoad.receiveShadow = true;
  group.add(ewRoad);

  // North & South Overpass Spurs
  for (const sz of [-1, 1]) {
    const spurZ = sz * 29;
    const spurSlab = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.75, 44), concreteMat);
    spurSlab.position.set(0, deckH - 0.375, spurZ);
    spurSlab.castShadow = true;
    spurSlab.receiveShadow = true;
    group.add(spurSlab);

    const spurRoad = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 44), deckMatNS);
    spurRoad.rotation.x = -Math.PI / 2;
    spurRoad.position.set(0, deckH + 0.02, spurZ);
    spurRoad.receiveShadow = true;
    group.add(spurRoad);

    // Side parapet safety walls along N/S arms (leaving central junction open!)
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.92, 43.2), parapetMat);
      rail.position.set(sx * 7.02, deckH + 0.46, spurZ);
      rail.castShadow = true;
      group.add(rail);
    }
  }

  // Side parapet safety walls along E/W arms (split at x ∈ [-7.25, 7.25] so N/S turn stays open)
  for (const sx of [-1, 1]) {
    const segLen = 43.5;
    const segX = sx * 29.25;
    for (const sz of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.92, 0.45), parapetMat);
      rail.position.set(segX, deckH + 0.46, sz * 7.02);
      rail.castShadow = true;
      group.add(rail);
    }
  }

  // Smooth central junction deck patch on top of flyover
  const centerPatch = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 14.6), juncDeckMat);
  centerPatch.rotation.x = -Math.PI / 2;
  centerPatch.position.set(0, deckH + 0.03, 0);
  centerPatch.receiveShadow = true;
  group.add(centerPatch);

  // Steel/concrete underside support cross-beams at pillar pairs
  for (const px of [-46, -24, 24, 46]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.95, 16.0), girderMat);
    beam.position.set(px, deckH - 1.1, 0);
    group.add(beam);
  }
  for (const pz of [-30, 30]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.95, 1.8), girderMat);
    beam.position.set(0, deckH - 1.1, pz);
    group.add(beam);
  }

  // Green Indonesian Highway Overhead Portal Sign over North & West approaches
  const gantryTex = createIndonesianBillboardTexture(
    'JALAN LAYANG NUSANTARA',
    '▲ PUSAT KOTA   |   TERMINAL & SPBU ◀',
    '#065f46',
    '#facc15',
    maxAnisotropy
  );
  const gantryMat = new THREE.MeshStandardMaterial({ map: gantryTex, roughness: 0.45 });
  disposables.push(gantryTex, gantryMat);

  for (const gPos of [
    { x: 0, z: -50, ry: 0 },
    { x: -50, z: 0, ry: Math.PI / 2 },
  ]) {
    const gantry = new THREE.Group();
    gantry.position.set(gPos.x, deckH, gPos.z);
    gantry.rotation.y = gPos.ry;

    for (const sx of [-7.0, 7.0]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 5.0, 8), girderMat);
      post.position.set(sx, 2.5, 0);
      gantry.add(post);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.26, 0.26), girderMat);
    cross.position.set(0, 4.9, 0);
    const board = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.1, 0.24), gantryMat);
    board.position.set(0, 4.85, 0);
    gantry.add(cross, board);
    group.add(gantry);
  }

  // Ensure no unused warning on spec
  void spec.radius;
}

interface UrbanMaterials {
  concreteMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  pillarMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  orangeBarrierMat: THREE.MeshStandardMaterial;
  whiteMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
}

function createSharedUrbanMaterials(
  hazardTex: THREE.CanvasTexture,
  woodTex: THREE.CanvasTexture,
  _maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): UrbanMaterials {
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.06 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8, metalness: 0.12 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6, metalness: 0.2 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82 });
  const orangeBarrierMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.52, metalness: 0.1 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.14,
    metalness: 0.82,
  });

  disposables.push(
    concreteMat,
    darkSteelMat,
    pillarMat,
    hazardMat,
    woodMat,
    orangeBarrierMat,
    whiteMat,
    glassMat
  );

  return {
    concreteMat,
    darkSteelMat,
    pillarMat,
    hazardMat,
    woodMat,
    orangeBarrierMat,
    whiteMat,
    glassMat,
  };
}

function buildUrbanObstacle(
  obs: ArenaObstacle,
  mats: UrbanMaterials,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, 0, obs.z);
  g.rotation.y = obs.rotationY || 0;

  if (obs.kind === 'pillar') {
    // Jalan Layang reinforced concrete pier with safety hazard base collar
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.35, 1.35, obs.depth + 0.35),
      mats.hazardMat
    );
    base.position.y = 0.675;
    base.castShadow = true;
    base.receiveShadow = true;

    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(obs.width * 0.42, obs.width * 0.46, obs.height - 1.35, 10),
      mats.pillarMat
    );
    col.position.y = 1.35 + (obs.height - 1.35) * 0.5;
    col.castShadow = true;
    col.receiveShadow = true;

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.4, 0.45, obs.depth + 0.4),
      mats.concreteMat
    );
    cap.position.y = obs.height - 0.225;
    g.add(base, col, cap);
  } else if (obs.kind === 'gedung_kantor') {
    const tex = createOfficeGlassFacadeTexture(obs.color || '#1e3a5f', maxAnisotropy);
    const towerMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.25,
      metalness: 0.65,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#1e3a5f',
      roughness: 0.45,
      metalness: 0.4,
    });
    disposables.push(tex, towerMat, accentMat);

    // Podium lobby
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.8, 3.6, obs.depth + 0.8),
      mats.concreteMat
    );
    podium.position.y = 1.8;
    podium.castShadow = true;
    podium.receiveShadow = true;
    g.add(podium);

    // Lobby canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.58, 0.35, 2.4), mats.darkSteelMat);
    canopy.position.set(0, 3.7, obs.depth * 0.5 + 1.2);
    g.add(canopy);

    // Main high-rise shaft
    const shaftH = obs.height - 3.6;
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width - 0.8, shaftH, obs.depth - 0.8),
      towerMat
    );
    shaft.position.y = 3.6 + shaftH * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    // Corner concrete mullions
    const cornerGeo = new THREE.BoxGeometry(0.95, obs.height, 0.95);
    disposables.push(cornerGeo);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rib = new THREE.Mesh(cornerGeo, accentMat);
        rib.position.set(sx * (obs.width * 0.5 - 0.4), obs.height * 0.5, sz * (obs.depth * 0.5 - 0.4));
        g.add(rib);
      }
    }

    // Rooftop crown parapet & mechanical penthouse + antenna
    const crown = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 0.9, obs.depth), accentMat);
    crown.position.y = obs.height + 0.45;
    const mech = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.42, 2.2, obs.depth * 0.42),
      mats.darkSteelMat
    );
    mech.position.y = obs.height + 1.9;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, 4.5, 6), mats.whiteMat);
    spire.position.y = obs.height + 4.8;
    g.add(crown, mech, spire);

    if (obs.label) {
      const signTex = createIndonesianBillboardTexture(
        obs.label,
        'GEDUNG PERKANTORAN',
        obs.color || '#1e3a5f',
        '#f59e0b',
        maxAnisotropy
      );
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
      disposables.push(signTex, signMat);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.65, 1.8, 0.3), signMat);
      sign.position.set(0, obs.height - 1.4, obs.depth * 0.5 - 0.25);
      g.add(sign);
    }
  } else if (obs.kind === 'pertokoan') {
    const wallPalette = ['#f8fafc', '#fef3c7', '#e0f2fe', '#fce7f3'];
    const palIdx = Math.abs(Math.round(obs.x + obs.z)) % wallPalette.length;
    const rukoTex = createRukoFacadeTexture(wallPalette[palIdx], maxAnisotropy);
    const rukoMat = new THREE.MeshStandardMaterial({ map: rukoTex, roughness: 0.78 });
    const awningColors = [0xdc2626, 0x0284c7, 0x16a34a, 0xd97706];
    const awningMat = new THREE.MeshStandardMaterial({
      color: awningColors[palIdx],
      roughness: 0.6,
    });
    disposables.push(rukoTex, rukoMat, awningMat);

    // Sidewalk apron
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.9, 0.35, obs.depth + 0.9),
      mats.concreteMat
    );
    base.position.y = 0.175;
    base.receiveShadow = true;
    g.add(base);

    // Main Ruko building block
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, obs.height - 0.6, obs.depth),
      rukoMat
    );
    body.position.y = 0.35 + (obs.height - 0.6) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Ground floor shop awning canopy (front & back)
    for (const sz of [-1, 1]) {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width * 0.94, 0.28, 1.85),
        awningMat
      );
      awning.position.set(0, 3.35, sz * (obs.depth * 0.5 + 0.85));
      awning.rotation.x = sz * 0.22;
      awning.castShadow = true;
      g.add(awning);
    }

    // Rooftop flat parapet + water tank (toren air khas ruko Indonesia)
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.3, 0.7, obs.depth + 0.3),
      mats.concreteMat
    );
    parapet.position.y = obs.height + 0.1;
    const toren = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 1.35, 10),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45 })
    );
    toren.position.set(obs.width * 0.28, obs.height + 1.1, -obs.depth * 0.22);
    g.add(parapet, toren);

    if (obs.label) {
      const signTex = createIndonesianBillboardTexture(
        obs.label,
        'BUKA SETIAP HARI',
        '#1e293b',
        '#f59e0b',
        maxAnisotropy
      );
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
      disposables.push(signTex, signMat);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.75, 1.25, 0.25), signMat);
      fascia.position.set(0, 4.15, obs.depth * 0.5 + 0.15);
      g.add(fascia);
    }
  } else if (obs.kind === 'spbu') {
    // Authentic Indonesian SPBU (center fuel island + wide cantilevered red/blue/white canopy)
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.25 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.38, metalness: 0.25 });
    const glowCeilMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef9c3,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    });
    disposables.push(redMat, blueMat, glowCeilMat);

    // Concrete pump island base (matches collision width/depth)
    const island = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, 0.45, obs.depth),
      mats.concreteMat
    );
    island.position.y = 0.225;
    island.receiveShadow = true;
    g.add(island);

    // 4 Fuel Dispenser Pumps
    for (let i = 0; i < 4; i++) {
      const px = -obs.width * 0.36 + i * (obs.width * 0.24);
      const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.05, 0.9), redMat);
      pumpBody.position.set(px, 1.45, 0);
      pumpBody.castShadow = true;
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.96), mats.darkSteelMat);
      screen.position.set(px, 1.85, 0);
      const pumpTop = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.32, 1.0), blueMat);
      pumpTop.position.set(px, 2.6, 0);
      g.add(pumpBody, screen, pumpTop);
    }

    // 2 Center Canopy Columns (inside island footprint so lanes remain drive-through!)
    for (const sx of [-obs.width * 0.28, obs.width * 0.28]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 5.4, 10), mats.whiteMat);
      col.position.set(sx, 2.7, 0);
      col.castShadow = true;
      g.add(col);
    }

    // Wide SPBU Canopy Overhead (24m x 16m at y = 5.5m)
    const canopyRed = new THREE.Mesh(new THREE.BoxGeometry(24, 0.9, 16), redMat);
    canopyRed.position.set(0, 5.95, 0);
    canopyRed.castShadow = true;
    const canopyBlueBand = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.35, 16.2), blueMat);
    canopyBlueBand.position.set(0, 5.45, 0);
    const canopyWhiteUnder = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.16, 15.2), glowCeilMat);
    canopyWhiteUnder.position.set(0, 5.25, 0);
    g.add(canopyRed, canopyBlueBand, canopyWhiteUnder);

    // SPBU Sign Board
    const spbuTex = createIndonesianBillboardTexture(
      'SPBU NUSANTARA',
      'PERTAMAX · PERTALITE · DEX',
      '#dc2626',
      '#0284c7',
      maxAnisotropy
    );
    const spbuSignMat = new THREE.MeshStandardMaterial({ map: spbuTex, roughness: 0.4 });
    disposables.push(spbuTex, spbuSignMat);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(12, 1.15, 0.28), spbuSignMat);
    fascia.position.set(0, 6.0, -8.15);
    const fascia2 = fascia.clone();
    fascia2.position.set(0, 6.0, 8.15);
    g.add(fascia, fascia2);
  } else if (obs.kind === 'terminal') {
    // Indonesian City Bus Terminal ("TERMINAL PALUHOMBO")
    const busBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.25 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
    disposables.push(busBlueMat, benchMat);

    // Raised Passenger Boarding Platform
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, 0.55, obs.depth),
      mats.concreteMat
    );
    platform.position.y = 0.275;
    platform.receiveShadow = true;
    g.add(platform);

    // Waiting Hall Wall & Glass Ticket Booth
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.72, 3.8, obs.depth * 0.52),
      mats.whiteMat
    );
    core.position.set(0, 2.45, -obs.depth * 0.12);
    core.castShadow = true;
    core.receiveShadow = true;
    const glassWin = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.56, 2.0, obs.depth * 0.54),
      mats.glassMat
    );
    glassWin.position.set(0, 2.6, -obs.depth * 0.12);
    g.add(core, glassWin);

    // Waiting benches along platform
    for (const bx of [-7.5, 0, 7.5]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.55, 0.9), benchMat);
      bench.position.set(bx, 0.85, obs.depth * 0.3);
      g.add(bench);
    }

    // Platform Roof Columns & Sawtooth Canopy
    for (const sx of [-obs.width * 0.42, 0, obs.width * 0.42]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.6, 8), mats.darkSteelMat);
      post.position.set(sx, 2.8, obs.depth * 0.36);
      post.castShadow = true;
      g.add(post);
    }
    const roofSlab = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 2.4, 0.55, obs.depth + 2.6),
      busBlueMat
    );
    roofSlab.position.set(0, 5.25, 0.3);
    roofSlab.rotation.x = -0.06;
    roofSlab.castShadow = true;
    g.add(roofSlab);

    const termTex = createIndonesianBillboardTexture(
      'TERMINAL PALUHOMBO',
      'JALUR BUS KOTA & TRANS NUSANTARA',
      '#0f172a',
      '#f59e0b',
      maxAnisotropy
    );
    const termMat = new THREE.MeshStandardMaterial({ map: termTex, roughness: 0.4 });
    disposables.push(termTex, termMat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(14, 1.4, 0.3), termMat);
    sign.position.set(0, 6.2, obs.depth * 0.5 + 0.9);
    g.add(sign);
  } else if (obs.kind === 'pos_parkir') {
    // Parking entry booth + striped boom barrier arm
    const booth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.0, 2.6), mats.whiteMat);
    booth.position.set(-0.9, 1.5, 0);
    booth.castShadow = true;
    const boothWin = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.1, 2.7), mats.glassMat);
    boothWin.position.set(-0.9, 2.0, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, 3.2), mats.orangeBarrierMat);
    roof.position.set(-0.9, 3.15, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 0.16), mats.hazardMat);
    arm.position.set(1.6, 1.15, 0);
    arm.rotation.z = 0.25;
    g.add(booth, boothWin, roof, arm);
  } else if (obs.id.startsWith('bus_')) {
    // Detailed Indonesian City Bus parked at Terminal Bay
    const busPaintMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#0284c7',
      roughness: 0.35,
      metalness: 0.35,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
    disposables.push(busPaintMat, tireMat);

    const lowerBody = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, 1.7, obs.depth),
      busPaintMat
    );
    lowerBody.position.y = 1.35;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;

    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width - 0.15, 1.2, obs.depth - 0.12),
      mats.glassMat
    );
    glassBand.position.y = 2.65;

    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width - 0.2, 0.45, obs.depth - 0.2),
      mats.whiteMat
    );
    roofCap.position.y = 3.45;
    const acPod = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.45, 0.4, obs.depth * 0.6),
      mats.concreteMat
    );
    acPod.position.y = 3.85;
    g.add(lowerBody, glassBand, roofCap, acPod);

    // 4 Bus Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.58, 0.58, 0.42, 12);
    wheelGeo.rotateX(Math.PI / 2);
    disposables.push(wheelGeo);
    for (const wx of [-obs.width * 0.32, obs.width * 0.32]) {
      for (const wz of [-obs.depth * 0.46, obs.depth * 0.46]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(wx, 0.58, wz);
        g.add(w);
      }
    }
  } else if (obs.kind === 'destructible_roadblock') {
    // Limited Destructible: Indonesian Orange-White Plastic/Concrete Road Barriers
    const alongX = obs.width >= obs.depth;
    const span = alongX ? obs.width : obs.depth;
    const count = Math.max(3, Math.round(span / 2.2));
    for (let i = 0; i < count; i++) {
      const off = -span * 0.38 + (i / (count - 1)) * span * 0.76;
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 1.85 : 1.0, 1.35, alongX ? 1.0 : 1.85),
        i % 2 === 0 ? mats.orangeBarrierMat : mats.whiteMat
      );
      seg.position.set(alongX ? off : 0, 0.68, alongX ? 0 : off);
      seg.castShadow = true;
      seg.receiveShadow = true;
      g.add(seg);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 1.9 : 1.04, 0.28, alongX ? 1.04 : 1.9),
        mats.hazardMat
      );
      stripe.position.set(alongX ? off : 0, 1.15, alongX ? 0 : off);
      g.add(stripe);
    }
  } else if (obs.kind === 'destructible_kiosk') {
    // Limited Destructible: Kios Koran / Minuman Pinggir Jalan
    const kBodyMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.72 });
    const tarpMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.68 });
    disposables.push(kBodyMat, tarpMat);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.85, 2.2, obs.depth * 0.82),
      kBodyMat
    );
    body.position.y = 1.1;
    body.castShadow = true;
    body.receiveShadow = true;

    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.9, 0.2, 0.75),
      mats.woodMat
    );
    counter.position.set(0, 1.05, obs.depth * 0.45);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.5, 0.25, obs.depth + 0.9),
      tarpMat
    );
    roof.position.set(0, 2.55, 0.2);
    roof.rotation.x = 0.14;
    roof.castShadow = true;
    g.add(body, counter, roof);
  } else if (obs.kind === 'destructible_crate') {
    const positions = [
      { x: -0.95, y: 0.85, z: -0.55, s: 1.7, ry: 0.1 },
      { x: 0.95, y: 0.85, z: 0.55, s: 1.7, ry: -0.15 },
      { x: 0.0, y: 2.35, z: 0.0, s: 1.45, ry: 0.22 },
    ];
    for (const p of positions) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(p.s, p.s, p.s), mats.woodMat);
      crate.position.set(p.x, p.y, p.z);
      crate.rotation.y = p.ry;
      crate.castShadow = true;
      crate.receiveShadow = true;
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(p.s + 0.08, 0.2, p.s + 0.08),
        mats.darkSteelMat
      );
      band.position.set(p.x, p.y, p.z);
      band.rotation.y = p.ry;
      g.add(crate, band);
    }
  } else {
    // Low concrete parking/median barrier
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, obs.height, obs.depth),
      mats.concreteMat
    );
    wall.position.y = obs.height * 0.5;
    wall.castShadow = true;
    wall.receiveShadow = true;
    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.2, 0.3, obs.depth + 0.2),
      mats.hazardMat
    );
    topCap.position.y = obs.height + 0.12;
    g.add(wall, topCap);
  }

  return g;
}

function buildTrafficLights(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.75 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 });
  const redGlow = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const yellowGlow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const greenGlow = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  disposables.push(poleMat, boxMat, redGlow, yellowGlow, greenGlow);

  const corners: Array<{ x: number; z: number; ry: number; active: 'red' | 'green' }> = [
    { x: -11.5, z: -11.5, ry: Math.PI / 4, active: 'green' },
    { x: 11.5, z: 11.5, ry: (-Math.PI * 3) / 4, active: 'green' },
    { x: -11.5, z: 88, ry: (Math.PI * 3) / 4, active: 'red' },
    { x: 88, z: -11.5, ry: -Math.PI / 4, active: 'red' },
    { x: -88, z: 11.5, ry: (Math.PI * 3) / 4, active: 'green' },
    { x: 88, z: 88, ry: (-Math.PI * 3) / 4, active: 'red' },
  ];

  for (const c of corners) {
    const tl = new THREE.Group();
    tl.position.set(c.x, 0, c.z);
    tl.rotation.y = c.ry;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 5.8, 8), poleMat);
    pole.position.y = 2.9;
    pole.castShadow = true;

    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.16), poleMat);
    arm.position.set(1.3, 5.5, 0);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.48), boxMat);
    head.position.set(2.35, 5.2, 0);

    const bulbGeo = new THREE.SphereGeometry(0.14, 8, 8);
    disposables.push(bulbGeo);
    const rLamp = new THREE.Mesh(bulbGeo, c.active === 'red' ? redGlow : boxMat);
    rLamp.position.set(2.35, 5.65, 0.24);
    const yLamp = new THREE.Mesh(bulbGeo, yellowGlow);
    yLamp.position.set(2.35, 5.2, 0.24);
    const gLamp = new THREE.Mesh(bulbGeo, c.active === 'green' ? greenGlow : boxMat);
    gLamp.position.set(2.35, 4.75, 0.24);

    tl.add(pole, arm, head, rLamp, yLamp, gLamp);
    group.add(tl);
  }
}

function buildIndonesianBillboards(
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): void {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 });
  disposables.push(frameMat);

  const boards: Array<{
    x: number;
    z: number;
    ry: number;
    headline: string;
    subline: string;
    bg: string;
    accent: string;
  }> = [
    {
      x: -20,
      z: -14,
      ry: 0.45,
      headline: 'UTAMAKAN KESELAMATAN',
      subline: 'PATUHI RAMBU & JALAN LAYANG KOTA',
      bg: '#0f172a',
      accent: '#facc15',
    },
    {
      x: 20,
      z: 14,
      ry: Math.PI + 0.45,
      headline: 'NUSANTARA COMBAT',
      subline: 'SDN PALUHOMBO 02 · LAST CAR STANDING',
      bg: '#065f46',
      accent: '#f59e0b',
    },
    {
      x: -87,
      z: -15,
      ry: Math.PI / 2,
      headline: 'CINTAI PRODUK INDONESIA',
      subline: 'KENDARAAN TEMPUR KARYA NUSANTARA',
      bg: '#991b1b',
      accent: '#facc15',
    },
    {
      x: 87,
      z: 15,
      ry: -Math.PI / 2,
      headline: 'AWAS TIKUNGAN TAJAM',
      subline: 'AREA PERTOKOAN & PERKANTORAN',
      bg: '#1e3a8a',
      accent: '#38bdf8',
    },
    {
      x: 15,
      z: -87,
      ry: 0,
      headline: 'SELAMAT DATANG',
      subline: 'KAWASAN BISNIS KOTA METROPOLITAN',
      bg: '#312e81',
      accent: '#fbbf24',
    },
  ];

  for (const b of boards) {
    const tex = createIndonesianBillboardTexture(b.headline, b.subline, b.bg, b.accent, maxAnisotropy);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 });
    disposables.push(tex, faceMat);

    const bb = new THREE.Group();
    bb.position.set(b.x, 0, b.z);
    bb.rotation.y = b.ry;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 7.2, 8), frameMat);
    pole.position.y = 3.6;
    pole.castShadow = true;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.6, 0.45), frameMat);
    frame.position.y = 8.4;
    frame.castShadow = true;

    const front = new THREE.Mesh(new THREE.PlaneGeometry(9.1, 4.1), faceMat);
    front.position.set(0, 8.4, 0.24);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(9.1, 4.1), faceMat);
    back.position.set(0, 8.4, -0.24);
    back.rotation.y = Math.PI;

    bb.add(pole, frame, front, back);
    group.add(bb);
  }
}

function buildUrbanTreesAndLamps(
  spec: ArenaSpec,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  // Streetlights (Lampu PJU) along outer ring & main avenues (kept clear of lanes)
  const lampSpots: Array<{ x: number; z: number; ry: number }> = [];
  for (const pos of [-85, -55, -26, 26, 55, 85]) {
    lampSpots.push({ x: -11.5, z: pos, ry: Math.PI / 2 });
    lampSpots.push({ x: 11.5, z: pos, ry: -Math.PI / 2 });
    lampSpots.push({ x: pos, z: -11.5, ry: 0 });
    lampSpots.push({ x: pos, z: 11.5, ry: Math.PI });
  }

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.7 });
  const headGeo = new THREE.BoxGeometry(0.45, 0.2, 1.25);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampSpots.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampSpots.length);
  const dummy = new THREE.Object3D();

  lampSpots.forEach((l, i) => {
    dummy.position.set(l.x, 3.1, l.z);
    dummy.rotation.set(0, l.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x + Math.sin(l.ry) * 0.55, 6.15, l.z + Math.cos(l.ry) * 0.55);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
  });
  poles.computeBoundingSphere();
  heads.computeBoundingSphere();
  group.add(poles, heads);
  disposables.push(poleGeo, poleMat, headGeo, headMat);

  // Urban Avenue Shade Trees (Pohon Angsana/Trembesi in sidewalk planters around perimeter & plazas)
  const treeCoords: Array<{ x: number; z: number; s: number }> = [
    { x: -14, z: -48, s: 1.0 },
    { x: 14, z: -48, s: 1.05 },
    { x: -14, z: 48, s: 1.0 },
    { x: 14, z: 48, s: 0.95 },
    { x: -48, z: -14, s: 1.0 },
    { x: 48, z: -14, s: 1.05 },
    { x: -48, z: 14, s: 0.95 },
    { x: 48, z: 14, s: 1.0 },
    { x: -86, z: -86, s: 1.15 },
    { x: 86, z: -86, s: 1.15 },
    { x: -86, z: 86, s: 1.15 },
    { x: 86, z: 86, s: 1.15 },
  ];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = spec.radius + 5.5 + (i % 2) * 3;
    treeCoords.push({
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      s: 0.9 + (i % 4) * 0.14,
    });
  }

  const planterGeo = new THREE.BoxGeometry(2.2, 0.55, 2.2);
  const planterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
  const tTrunkGeo = new THREE.CylinderGeometry(0.28, 0.4, 3.6, 7);
  const tTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
  const tCrownGeo = new THREE.DodecahedronGeometry(2.65, 1);
  const tCrownMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.84 });

  const planters = new THREE.InstancedMesh(planterGeo, planterMat, treeCoords.length);
  const trunks = new THREE.InstancedMesh(tTrunkGeo, tTrunkMat, treeCoords.length);
  const crowns = new THREE.InstancedMesh(tCrownGeo, tCrownMat, treeCoords.length);
  const tint = new THREE.Color();

  treeCoords.forEach((t, i) => {
    dummy.position.set(t.x, 0.275, t.z);
    dummy.rotation.set(0, i * 0.5, 0);
    dummy.scale.set(t.s, 1, t.s);
    dummy.updateMatrix();
    planters.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, 0.55 + 1.8 * t.s, t.z);
    dummy.scale.setScalar(t.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, 0.55 + 4.3 * t.s, t.z);
    dummy.scale.set(t.s * 1.15, t.s * 0.9, t.s * 1.15);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.35 + (i % 3) * 0.02, 0.58, 0.27 + (i % 4) * 0.035);
    crowns.setColorAt(i, tint);
  });

  planters.computeBoundingSphere();
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  group.add(planters, trunks, crowns);
  disposables.push(planterGeo, planterMat, tTrunkGeo, tTrunkMat, tCrownGeo, tCrownMat);
}
