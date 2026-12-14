import * as THREE from 'three';
import { ArenaObstacle, ArenaSpec } from '../../../types/game';
import {
  createAsphaltRoadTexture,
  createBambooWoodTexture,
  createGroundTexture,
  createHazardStripeTexture,
  createIndonesianBillboardTexture,
  createIndonesianRoadSignTexture,
  createIndustrialFactoryTexture,
  createPanturaHighwayTexture,
  createRiverWaterTexture,
  createRukoFacadeTexture,
  createTruckRestAreaTexture,
  createWarehouseCladdingTexture,
} from '../materials';
import { buildCommonCoverObstacle, isCommonCoverKind } from './CoverObstacleBuilder';

export interface PanturaRacingWarBuildExtras {
  destructibleMeshes: Map<string, THREE.Group>;
  animatedWaterTex: THREE.Texture;
}

export function buildPanturaRacingWarEnvironment(
  spec: ArenaSpec,
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): PanturaRacingWarBuildExtras {
  const destructibleMeshes = new Map<string, THREE.Group>();

  // 1. Procedural Sunny Pantura Textures (SRGBColorSpace + maxAnisotropy)
  const groundTex = createGroundTexture('#4c5b3e', '#3b492e', '#eab308', maxAnisotropy, 36);
  const highwayTexEW = createPanturaHighwayTexture(maxAnisotropy, 1, 20);
  const highwayTexRing = createAsphaltRoadTexture(maxAnisotropy, 1, 24);
  const roadTexNS = createAsphaltRoadTexture(maxAnisotropy, 1, 16);
  const roadTexSecEW = createAsphaltRoadTexture(maxAnisotropy, 1, 14);
  const restAreaTex = createTruckRestAreaTexture(maxAnisotropy);
  const waterTex = createRiverWaterTexture(maxAnisotropy);
  const hazardTex = createHazardStripeTexture(maxAnisotropy);
  const woodTex = createBambooWoodTexture('#8b5a2b', maxAnisotropy);

  disposables.push(
    groundTex,
    highwayTexEW,
    highwayTexRing,
    roadTexNS,
    roadTexSecEW,
    restAreaTex,
    waterTex,
    hazardTex,
    woodTex
  );

  // 2. Vast Sunlit Pantura Coastal Plain (no floating edge void)
  const groundGeo = new THREE.CircleGeometry(spec.radius * 3.1, 64);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.9,
    metalness: 0.04,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  // Sparkling Northern Java Sea (Laut Jawa) along far Northern horizon (z < -160)
  const seaGeo = new THREE.PlaneGeometry(820, 280);
  const seaMat = new THREE.MeshPhysicalMaterial({
    map: waterTex,
    color: 0x0284c7,
    roughness: 0.22,
    metalness: 0.45,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -0.18, -304);
  seaMesh.receiveShadow = true;
  group.add(seaMesh);

  const sandGeo = new THREE.PlaneGeometry(820, 18);
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xd6b57c, roughness: 0.95 });
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.rotation.x = -Math.PI / 2;
  sandMesh.position.set(0, 0.015, -162);
  group.add(sandMesh);
  disposables.push(seaGeo, seaMat, sandGeo, sandMat);

  // 3. Sungai Pantura (N-S River at x = 52, width = 16)
  const riverX = spec.riverX ?? 52;
  const riverW = spec.riverWidth ?? 16;
  const riverGeo = new THREE.PlaneGeometry(riverW, 380);
  const riverMat = new THREE.MeshPhysicalMaterial({
    map: waterTex,
    roughness: 0.16,
    metalness: 0.55,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
  });
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.rotation.x = -Math.PI / 2;
  riverMesh.position.set(riverX, -0.32, 0);
  riverMesh.receiveShadow = true;
  group.add(riverMesh);

  const bankMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const bankGeo = new THREE.BoxGeometry(1.2, 0.85, 360);
  for (const sx of [-1, 1]) {
    const bank = new THREE.Mesh(bankGeo, bankMat);
    bank.position.set(riverX + sx * (riverW * 0.5 + 0.4), 0.05, 0);
    bank.receiveShadow = true;
    group.add(bank);
  }
  disposables.push(riverGeo, riverMat, bankMat, bankGeo);

  // Playable Perimeter Boundary Line (amber highway edge line)
  const ringGeo = new THREE.RingGeometry(spec.radius - 1.15, spec.radius + 1.15, 72);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    emissive: 0xca8a04,
    emissiveIntensity: 0.2,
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

  // 4. Jalan Raya Pantura Panjang, Tikungan Lingkar Luar & Jalur Alternatif
  buildPanturaRoadNetwork(
    riverX,
    riverW,
    highwayTexEW,
    highwayTexRing,
    roadTexNS,
    roadTexSecEW,
    restAreaTex,
    group,
    disposables
  );

  // 5. 3 Jembatan Pantura spanning Sungai Pantura
  buildPanturaBridges(spec, hazardTex, group, disposables);

  // 6. Perlintasan Sebidang Kereta Api (x = -56, running N-S across the highway & bypass)
  buildRailwayCrossing(maxAnisotropy, group, disposables);

  // 7. Obstacles: SPBU, Warung Makan, Pabrik Kawasan Industri, Gudang, Truk Parkir, Destructibles
  const sharedMats = createSharedPanturaMaterials(hazardTex, woodTex, disposables);
  for (const obs of spec.obstacles) {
    const built = isCommonCoverKind(obs.kind)
      ? buildCommonCoverObstacle(obs, 0, maxAnisotropy, disposables)
      : buildPanturaObstacle(obs, sharedMats, maxAnisotropy, disposables);
    group.add(built);
    if (obs.destructible) {
      destructibleMeshes.set(obs.id, built);
    }
  }

  // 8. Papan Petunjuk Berbahasa Indonesia (Overhead Highway Gantries & Roadside Signs)
  buildPanturaRoadSigns(maxAnisotropy, group, disposables);

  // 9. Tropical Roadside Palms, Shade Trees & Distant Industrial/Coastal Backdrop
  buildPanturaFoliageAndBackdrop(spec, riverX, group, disposables);

  return {
    destructibleMeshes,
    animatedWaterTex: waterTex,
  };
}

function buildPanturaRoadNetwork(
  riverX: number,
  riverW: number,
  highwayTexEW: THREE.Texture,
  highwayTexRing: THREE.Texture,
  roadTexNS: THREE.Texture,
  roadTexSecEW: THREE.Texture,
  restAreaTex: THREE.Texture,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const mainMatEW = new THREE.MeshStandardMaterial({
    map: highwayTexEW,
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const secMatEW = new THREE.MeshStandardMaterial({
    map: roadTexSecEW,
    roughness: 0.82,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const roadMatNS = new THREE.MeshStandardMaterial({
    map: roadTexNS,
    roughness: 0.82,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const darkAsphaltMat = new THREE.MeshStandardMaterial({
    map: highwayTexRing,
    color: 0x3b424e,
    roughness: 0.84,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const restMat = new THREE.MeshStandardMaterial({
    map: restAreaTex,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  disposables.push(mainMatEW, secMatEW, roadMatNS, darkAsphaltMat, restMat);

  const riverWest = riverX - riverW * 0.5;
  const riverEast = riverX + riverW * 0.5;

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

  // Main 4-Lane Pantura Highway (z = -8), split cleanly across the river
  const westMainLen = riverWest - -146;
  addRoad(-146 + westMainLen * 0.5, -8, 24, westMainLen, 0.058, Math.PI / 2, mainMatEW);
  const eastMainLen = 146 - riverEast;
  addRoad(riverEast + eastMainLen * 0.5, -8, 24, eastMainLen, 0.058, Math.PI / 2, mainMatEW);

  // Southern Bypass / Truck Corridor (z = 68), split at river
  const westSouthLen = riverWest - -106;
  addRoad(-106 + westSouthLen * 0.5, 68, 16, westSouthLen, 0.052, Math.PI / 2, secMatEW);
  const eastSouthLen = 122 - riverEast;
  addRoad(riverEast + eastSouthLen * 0.5, 68, 16, eastSouthLen, 0.052, Math.PI / 2, secMatEW);

  // Northern Coastal Ring Chord (z = -108), split at river
  const westNorthLen = riverWest - -78;
  addRoad(-78 + westNorthLen * 0.5, -108, 14, westNorthLen, 0.052, Math.PI / 2, secMatEW);
  const eastNorthLen = 84 - riverEast;
  addRoad(riverEast + eastNorthLen * 0.5, -108, 14, eastNorthLen, 0.052, Math.PI / 2, secMatEW);

  // Sweeping Curved Outer Tikungan (West curve & East curve — never crossing river water)
  const westCurveGeo = new THREE.RingGeometry(101, 115, 34, 1, Math.PI * 0.61, Math.PI * 0.78);
  const westCurve = new THREE.Mesh(westCurveGeo, darkAsphaltMat);
  westCurve.rotation.x = -Math.PI / 2;
  westCurve.position.y = 0.046;
  westCurve.receiveShadow = true;
  group.add(westCurve);

  const eastCurveGeo = new THREE.RingGeometry(101, 115, 28, 1, -Math.PI * 0.28, Math.PI * 0.56);
  const eastCurve = new THREE.Mesh(eastCurveGeo, darkAsphaltMat);
  eastCurve.rotation.x = -Math.PI / 2;
  eastCurve.position.y = 0.046;
  eastCurve.receiveShadow = true;
  group.add(eastCurve);
  disposables.push(westCurveGeo, eastCurveGeo);

  // North-South Connector Roads
  addRoad(-12, 0, 14, 234, 0.054, 0, roadMatNS);
  addRoad(-88, -3, 12, 184, 0.05, 0, roadMatNS);
  addRoad(76, -12, 13, 206, 0.05, 0, roadMatNS);

  // Junction patches so intersections look crisp
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x2f353f, roughness: 0.85 });
  disposables.push(patchMat);
  addRoad(-12, -8, 16, 25, 0.064, 0, patchMat);
  addRoad(-88, -8, 14, 25, 0.064, 0, patchMat);
  addRoad(76, -8, 15, 25, 0.064, 0, patchMat);
  addRoad(-12, 68, 16, 17, 0.062, 0, patchMat);
  addRoad(76, 68, 15, 17, 0.062, 0, patchMat);

  // Area Parkir Truk Pantura (SW Rest Area Pad at x = -82, z = 42)
  const restGeo = new THREE.PlaneGeometry(54, 34);
  const restMesh = new THREE.Mesh(restGeo, restMat);
  restMesh.rotation.x = -Math.PI / 2;
  restMesh.position.set(-82, 0.055, 42);
  restMesh.receiveShadow = true;
  group.add(restMesh);
  disposables.push(restGeo);
}

function buildPanturaBridges(
  spec: ArenaSpec,
  hazardTex: THREE.Texture,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.78,
    metalness: 0.12,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.85,
    metalness: 0.08,
  });
  const railMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.5,
    metalness: 0.25,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  disposables.push(deckMat, concreteMat, railMat, stripeMat);

  for (const br of spec.bridges || []) {
    const bg = new THREE.Group();
    bg.position.set(br.x, 0, br.z);

    // Concrete deck slab (top aligns with br.deckHeight)
    const deckGeo = new THREE.BoxGeometry(br.length, 0.55, br.width);
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = br.deckHeight - 0.275;
    deck.castShadow = true;
    deck.receiveShadow = true;
    bg.add(deck);
    disposables.push(deckGeo);

    // Center yellow line on bridge deck
    const centerGeo = new THREE.PlaneGeometry(br.length - 1, 0.45);
    const center = new THREE.Mesh(centerGeo, stripeMat);
    center.rotation.x = -Math.PI / 2;
    center.position.y = br.deckHeight + 0.02;
    bg.add(center);
    disposables.push(centerGeo);

    // Concrete support piers anchored in river bed
    const pierGeo = new THREE.CylinderGeometry(0.65, 0.82, br.deckHeight + 0.6, 10);
    disposables.push(pierGeo);
    for (const px of [-br.length * 0.34, br.length * 0.34]) {
      for (const pz of [-br.width * 0.38, br.width * 0.38]) {
        const pier = new THREE.Mesh(pierGeo, concreteMat);
        pier.position.set(px, (br.deckHeight - 0.5) * 0.5, pz);
        pier.castShadow = true;
        bg.add(pier);
      }
    }

    // Raised concrete & hazard guardrails along North and South bridge sides
    const curbGeo = new THREE.BoxGeometry(br.length, 0.95, 0.65);
    const postGeo = new THREE.BoxGeometry(0.75, 1.35, 0.75);
    disposables.push(curbGeo, postGeo);
    for (const sz of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, concreteMat);
      curb.position.set(0, br.deckHeight + 0.47, sz * (br.width * 0.5 - 0.35));
      curb.castShadow = true;
      bg.add(curb);

      const post = new THREE.Mesh(postGeo, railMat);
      post.position.set(-br.length * 0.46, br.deckHeight + 0.68, sz * (br.width * 0.5 - 0.35));
      bg.add(post);

      const post2 = new THREE.Mesh(postGeo, railMat);
      post2.position.set(br.length * 0.46, br.deckHeight + 0.68, sz * (br.width * 0.5 - 0.35));
      bg.add(post2);
    }

    group.add(bg);
  }
}

function buildRailwayCrossing(
  maxAnisotropy: number,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const trackX = -56;
  const ballastGeo = new THREE.PlaneGeometry(5.6, 268);
  const ballastMat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const ballast = new THREE.Mesh(ballastGeo, ballastMat);
  ballast.rotation.x = -Math.PI / 2;
  ballast.position.set(trackX, 0.042, 0);
  group.add(ballast);
  disposables.push(ballastGeo, ballastMat);

  // Wooden railway sleepers (InstancedMesh flush with surface so cars drive smoothly)
  const sleeperCount = 92;
  const sleeperGeo = new THREE.BoxGeometry(3.8, 0.06, 0.36);
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.92 });
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < sleeperCount; i++) {
    dummy.position.set(trackX, 0.055, -135 + i * 2.95);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
  }
  sleepers.computeBoundingSphere();
  group.add(sleepers);
  disposables.push(sleeperGeo, sleeperMat);

  // Twin parallel steel rails
  const railGeo = new THREE.BoxGeometry(0.16, 0.075, 272);
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.85,
    roughness: 0.25,
  });
  for (const offset of [-0.95, 0.95]) {
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(trackX + offset, 0.075, 0);
    group.add(rail);
  }
  disposables.push(railGeo, railMat);

  // Yellow-black warning strips on the road crossings (z = -8 & z = 68)
  const warnTex = createHazardStripeTexture(maxAnisotropy);
  const warnMat = new THREE.MeshStandardMaterial({
    map: warnTex,
    roughness: 0.58,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const warnGeoMain = new THREE.PlaneGeometry(1.6, 23.5);
  const warnGeoSec = new THREE.PlaneGeometry(1.4, 15.5);
  disposables.push(warnTex, warnMat, warnGeoMain, warnGeoSec);

  for (const sx of [-3.6, 3.6]) {
    const wm = new THREE.Mesh(warnGeoMain, warnMat);
    wm.rotation.x = -Math.PI / 2;
    wm.position.set(trackX + sx, 0.078, -8);
    group.add(wm);

    const ws = new THREE.Mesh(warnGeoSec, warnMat);
    ws.rotation.x = -Math.PI / 2;
    ws.position.set(trackX + sx, 0.078, 68);
    group.add(ws);
  }

  // Palang Pintu Perlintasan KA (4 raised striped barrier arms at shoulders — clear of road lanes)
  const postMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.35 });
  const armMat = new THREE.MeshStandardMaterial({ map: warnTex, roughness: 0.45 });
  const redLampMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const baseGeo = new THREE.BoxGeometry(0.95, 1.3, 0.95);
  const armGeo = new THREE.BoxGeometry(0.18, 8.2, 0.18);
  const lampGeo = new THREE.SphereGeometry(0.24, 10, 10);
  disposables.push(postMat, armMat, redLampMat, baseGeo, armGeo, lampGeo);

  const gateCoords = [
    { x: trackX - 4.4, z: -21.2, tilt: 0.26 },
    { x: trackX + 4.4, z: 5.2, tilt: -0.26 },
    { x: trackX - 4.4, z: 59.0, tilt: 0.28 },
    { x: trackX + 4.4, z: 77.0, tilt: -0.28 },
  ];
  for (const g of gateCoords) {
    const gg = new THREE.Group();
    gg.position.set(g.x, 0, g.z);

    const base = new THREE.Mesh(baseGeo, postMat);
    base.position.y = 0.65;
    base.castShadow = true;
    gg.add(base);

    // Raised crossing arm pointing high upward (safe clearance!)
    const arm = new THREE.Mesh(armGeo, armMat);
    arm.position.set(g.tilt > 0 ? 1.0 : -1.0, 4.9, 0);
    arm.rotation.z = -g.tilt;
    arm.castShadow = true;
    gg.add(arm);

    const lamp = new THREE.Mesh(lampGeo, redLampMat);
    lamp.position.set(0, 1.55, 0);
    gg.add(lamp);

    group.add(gg);
  }
}

interface SharedPanturaMaterials {
  concreteMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  roofTileMat: THREE.MeshStandardMaterial;
  zincRoofMat: THREE.MeshStandardMaterial;
  spbuRedMat: THREE.MeshStandardMaterial;
  whiteTrimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
}

function createSharedPanturaMaterials(
  hazardTex: THREE.Texture,
  woodTex: THREE.Texture,
  disposables: Array<{ dispose: () => void }>
): SharedPanturaMaterials {
  const mats: SharedPanturaMaterials = {
    concreteMat: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.1 }),
    darkSteelMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.68 }),
    roofTileMat: new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 }),
    zincRoofMat: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.45 }),
    spbuRedMat: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.3 }),
    whiteTrimMat: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.52 }),
    glassMat: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.65 }),
    tireMat: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92 }),
    hazardMat: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55 }),
    woodMat: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.84 }),
  };
  disposables.push(...Object.values(mats));
  return mats;
}

function buildPanturaObstacle(
  obs: ArenaObstacle,
  mats: SharedPanturaMaterials,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, 0, obs.z);
  g.rotation.y = obs.rotationY || 0;

  if (obs.kind === 'spbu') {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 2, 0.24, obs.depth + 2.5), mats.concreteMat);
    pad.position.y = 0.12;
    g.add(pad);

    for (const px of [-obs.width * 0.36, 0, obs.width * 0.36]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.75, obs.height - 1.2, 0.75), mats.whiteTrimMat);
      col.position.set(px, (obs.height - 1.2) * 0.5, 0);
      col.castShadow = true;
      g.add(col);
    }
    for (const px of [-obs.width * 0.18, obs.width * 0.18]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.9), mats.spbuRedMat);
      pump.position.set(px, 1.2, 0);
      pump.castShadow = true;
      g.add(pump);
    }

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 1.4, 1.25, obs.depth + 2.4), mats.spbuRedMat);
    canopy.position.y = obs.height - 0.65;
    canopy.castShadow = true;
    g.add(canopy);

    const fasciaTex = createIndonesianBillboardTexture(
      obs.label || 'SPBU PANTURA 24 JAM',
      'PASTI PAS · SOLAR & PERTAMAX',
      '#b91c1c',
      '#f8fafc',
      maxAnisotropy
    );
    const fasciaMat = new THREE.MeshStandardMaterial({ map: fasciaTex, roughness: 0.42 });
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.6, 0.9, obs.depth + 2.55), fasciaMat);
    fascia.position.y = obs.height - 0.65;
    g.add(fascia);
    disposables.push(fasciaTex, fasciaMat);
    return g;
  }

  if (obs.kind === 'warung') {
    const tex = createRukoFacadeTexture('#fef3c7', maxAnisotropy);
    const wallMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height - 1.0, obs.depth), wallMat);
    body.position.y = (obs.height - 1.0) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.8, 0.25, 2.6), mats.spbuRedMat);
    awning.position.set(0, 2.55, obs.depth * 0.5 + 1.05);
    awning.rotation.x = 0.2;
    g.add(awning);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 1.1, 0.85, obs.depth + 1.1), mats.roofTileMat);
    roof.position.y = obs.height - 0.5;
    roof.castShadow = true;
    g.add(roof);

    const signTex = createIndonesianBillboardTexture(
      obs.label || 'WARUNG MAKAN PANTURA',
      'SOTO · NASI RAMES · KOPI PANAS',
      '#15803d',
      '#facc15',
      maxAnisotropy
    );
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.84, 1.15, 0.22), signMat);
    sign.position.set(0, obs.height + 0.45, obs.depth * 0.5 + 0.15);
    g.add(sign);
    disposables.push(tex, wallMat, signTex, signMat);
    return g;
  }

  if (obs.kind === 'pos_perlintasan') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.6, 0.3, obs.depth + 0.6), mats.concreteMat);
    base.position.y = 0.15;
    g.add(base);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.78 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height - 1.1, obs.depth), bodyMat);
    body.position.y = (obs.height - 1.1) * 0.5 + 0.25;
    body.castShadow = true;
    g.add(body);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.08, 0.5, obs.depth + 0.08), stripeMat);
    stripe.position.y = 1.4;
    g.add(stripe);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.1, 0.9, obs.depth * 0.75), mats.glassMat);
    glassBand.position.y = 2.45;
    g.add(glassBand);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(obs.width * 0.82, 1.45, 4), mats.roofTileMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = obs.height - 0.15;
    roof.castShadow = true;
    g.add(roof);
    disposables.push(bodyMat, stripeMat);
    return g;
  }

  if (obs.kind === 'pabrik_industri') {
    const tex = createIndustrialFactoryTexture(obs.color || '#334155', '#eab308', maxAnisotropy);
    const wallMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.25 });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height - 2.2, obs.depth), wallMat);
    hall.position.y = (obs.height - 2.2) * 0.5;
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // Sawtooth industrial roof bays
    for (const rx of [-obs.width * 0.26, obs.width * 0.26]) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.44, 2.1, obs.depth - 0.8), mats.zincRoofMat);
      bay.position.set(rx, obs.height - 1.15, 0);
      bay.castShadow = true;
      g.add(bay);
    }

    // Tall factory smokestack with red-white aviation bands
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.35, 9.5, 12), mats.concreteMat);
    stack.position.set(obs.width * 0.36, obs.height + 3.2, -obs.depth * 0.28);
    stack.castShadow = true;
    g.add(stack);

    const stackCap = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 1.4, 12), mats.spbuRedMat);
    stackCap.position.set(obs.width * 0.36, obs.height + 7.2, -obs.depth * 0.28);
    g.add(stackCap);

    // Twin industrial silos beside factory hall
    for (const sz of [-obs.depth * 0.22, obs.depth * 0.22]) {
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, obs.height - 1.2, 14), mats.whiteTrimMat);
      silo.position.set(-obs.width * 0.38, (obs.height - 1.2) * 0.5, sz);
      silo.castShadow = true;
      g.add(silo);
    }

    const signTex = createIndonesianBillboardTexture(
      obs.label || 'KAWASAN INDUSTRI PANTURA',
      'ZONA MANUFAKTUR & LOGISTIK',
      '#0f172a',
      '#eab308',
      maxAnisotropy
    );
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.72, 1.6, 0.3), signMat);
    sign.position.set(0, obs.height - 2.6, obs.depth * 0.5 + 0.22);
    g.add(sign);
    disposables.push(tex, wallMat, signTex, signMat);
    return g;
  }

  if (obs.kind === 'gudang') {
    const tex = createWarehouseCladdingTexture('#475569', '#f59e0b', maxAnisotropy);
    const wallMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.28 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height - 1.6, obs.depth), wallMat);
    body.position.y = (obs.height - 1.6) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.9, 1.2, obs.depth + 0.9), mats.zincRoofMat);
    roof.position.y = obs.height - 1.0;
    roof.castShadow = true;
    g.add(roof);

    const signTex = createIndonesianBillboardTexture(
      obs.label || 'GUDANG PANTURA',
      'DISTRIBUSI JAWA UTARA',
      '#1e293b',
      '#f59e0b',
      maxAnisotropy
    );
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.68, 1.35, 0.25), signMat);
    sign.position.set(0, obs.height - 2.1, obs.depth * 0.5 + 0.2);
    g.add(sign);
    disposables.push(tex, wallMat, signTex, signMat);
    return g;
  }

  if (obs.kind === 'truk_pantura') {
    const longAlongX = obs.width > obs.depth;
    const length = Math.max(obs.width, obs.depth);
    const width = Math.min(obs.width, obs.depth);
    const truckGrp = new THREE.Group();
    if (!longAlongX) truckGrp.rotation.y = Math.PI / 2;

    const cabMat = new THREE.MeshStandardMaterial({ color: obs.color || '#0284c7', roughness: 0.42, metalness: 0.35 });
    const cargoMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.62, metalness: 0.2 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.7, width * 0.88), cabMat);
    cab.position.set(length * 0.34, 1.85, 0);
    cab.castShadow = true;
    truckGrp.add(cab);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.0, width * 0.78), mats.glassMat);
    wind.position.set(length * 0.34 + 1.42, 2.35, 0);
    truckGrp.add(wind);

    const cargo = new THREE.Mesh(new THREE.BoxGeometry(length * 0.66, 2.95, width * 0.94), cargoMat);
    cargo.position.set(-length * 0.14, 2.1, 0);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    truckGrp.add(cargo);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(length * 0.92, 0.48, width * 0.7), mats.darkSteelMat);
    chassis.position.set(0, 0.68, 0);
    truckGrp.add(chassis);

    const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.44, 12);
    for (const wx of [-length * 0.35, -length * 0.12, length * 0.34]) {
      for (const wz of [-width * 0.44, width * 0.44]) {
        const w = new THREE.Mesh(wheelGeo, mats.tireMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, 0.55, wz);
        truckGrp.add(w);
      }
    }
    g.add(truckGrp);
    disposables.push(cabMat, cargoMat, wheelGeo);
    return g;
  }

  if (obs.destructible) {
    if (obs.kind === 'destructible_roadblock') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height * 0.72, obs.depth), mats.hazardMat);
      bar.position.y = obs.height * 0.6;
      bar.castShadow = true;
      g.add(bar);
      for (const lx of [-obs.width * 0.38, obs.width * 0.38]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, obs.height * 0.6, obs.depth * 1.15), mats.darkSteelMat);
        leg.position.set(lx, obs.height * 0.3, 0);
        g.add(leg);
      }
    } else if (obs.kind === 'destructible_kiosk') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height - 0.6, obs.depth), mats.woodMat);
      body.position.y = (obs.height - 0.6) * 0.5;
      body.castShadow = true;
      g.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.7, 0.45, obs.depth + 0.7), mats.spbuRedMat);
      roof.position.y = obs.height - 0.25;
      g.add(roof);
    } else {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), mats.woodMat);
      crate.position.y = obs.height * 0.5;
      crate.castShadow = true;
      g.add(crate);
    }
    return g;
  }

  // Concrete highway barrier
  const barrier = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), mats.concreteMat);
  barrier.position.y = obs.height * 0.5;
  barrier.castShadow = true;
  barrier.receiveShadow = true;
  g.add(barrier);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.16, 0.26, obs.depth + 0.16), mats.hazardMat);
  cap.position.y = obs.height + 0.08;
  g.add(cap);
  return g;
}

function buildPanturaRoadSigns(
  maxAnisotropy: number,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.34 });
  disposables.push(steelMat);

  // 2 Overhead Highway Gantries straddling the 24m Main Pantura Highway (clear height y = 6.8m)
  const gantries = [
    {
      x: -24,
      z: -8,
      line1: 'JALUR PANTURA · JAKARTA ←',
      line2: '→ CIREBON · SEMARANG · SURABAYA',
      bg: '#047857',
    },
    {
      x: 22,
      z: -8,
      line1: 'JEMBATAN PANTURA 100M →',
      line2: 'KAWASAN INDUSTRI · GUDANG LOGISTIK',
      bg: '#047857',
    },
  ];
  const legGeo = new THREE.CylinderGeometry(0.28, 0.34, 8.8, 8);
  const beamGeo = new THREE.BoxGeometry(0.35, 0.45, 26.8);
  const boardGeo = new THREE.BoxGeometry(0.32, 2.7, 13.8);
  disposables.push(legGeo, beamGeo, boardGeo);

  for (const gt of gantries) {
    const gg = new THREE.Group();
    gg.position.set(gt.x, 0, gt.z);

    for (const sz of [-12.8, 12.8]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(0, 4.4, sz);
      leg.castShadow = true;
      gg.add(leg);
    }
    const beam = new THREE.Mesh(beamGeo, steelMat);
    beam.position.set(0, 8.35, 0);
    gg.add(beam);

    const tex = createIndonesianRoadSignTexture(gt.line1, gt.line2, gt.bg, maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.12 });
    const board = new THREE.Mesh(boardGeo, mat);
    board.position.set(0, 8.15, 0);
    gg.add(board);

    disposables.push(tex, mat);
    group.add(gg);
  }

  // 4 Roadside Directional & Safety Signs
  const roadsideSigns = [
    {
      x: -64,
      z: -23,
      rotY: 0,
      line1: 'AWAS PERLINTASAN KA',
      line2: 'KURANGI KECEPATAN · TENGOK KIRI KANAN',
      bg: '#eab308',
    },
    {
      x: -66,
      z: 22,
      rotY: Math.PI / 4,
      line1: 'REST AREA & PARKIR TRUK',
      line2: 'WARUNG MAKAN PANTURA 50M ↓',
      bg: '#047857',
    },
    {
      x: -112,
      z: -26,
      rotY: -0.25,
      line1: 'SPBU PANTURA 24 JAM',
      line2: 'SOLAR · PERTAMAX · ISI ANGIN',
      bg: '#1d4ed8',
    },
    {
      x: 78,
      z: -26,
      rotY: 0.3,
      line1: 'KAWASAN INDUSTRI PANTURA',
      line2: 'PABRIK BAJA · TEKSTIL · GUDANG',
      bg: '#047857',
    },
  ];
  const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 5.4, 8);
  const signGeo = new THREE.BoxGeometry(5.6, 2.2, 0.22);
  disposables.push(postGeo, signGeo);

  for (const rs of roadsideSigns) {
    const sg = new THREE.Group();
    sg.position.set(rs.x, 0, rs.z);
    sg.rotation.y = rs.rotY;

    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.y = 2.7;
    post.castShadow = true;
    sg.add(post);

    const tex = createIndonesianRoadSignTexture(rs.line1, rs.line2, rs.bg, maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
    const board = new THREE.Mesh(signGeo, mat);
    board.position.y = 4.9;
    sg.add(board);

    disposables.push(tex, mat);
    group.add(sg);
  }
}

function buildPanturaFoliageAndBackdrop(
  spec: ArenaSpec,
  riverX: number,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Roadside Tropical Coastal Palms & Shade Trees outside playable radius
  const treeCoords: Array<{ x: number; z: number; s: number }> = [];
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    const r = spec.radius + 7 + (i % 4) * 5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.abs(x - riverX) < 12) continue;
    treeCoords.push({ x, z, s: 0.85 + (i % 4) * 0.16 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.38, 0.58, 6.4, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.94 });
  const crownGeo = new THREE.DodecahedronGeometry(3.4, 1);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.82 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCoords.length);
  treeCoords.forEach((t, idx) => {
    dummy.position.set(t.x, 3.2 * t.s, t.z);
    dummy.rotation.set(0, idx * 0.5, 0);
    dummy.scale.set(t.s, t.s, t.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, 7.1 * t.s, t.z);
    dummy.scale.set(t.s * 1.25, t.s * 0.88, t.s * 1.25);
    dummy.updateMatrix();
    crowns.setMatrixAt(idx, dummy.matrix);

    tint.setHSL(0.32 + (idx % 3) * 0.02, 0.58, 0.28 + (idx % 4) * 0.03);
    crowns.setColorAt(idx, tint);
  });
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  group.add(trunks, crowns);
  disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);

  // Distant East/South Factory & Silo Horizon Silhouettes (beyond road exits)
  const distBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const distMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.2 });
  const distCoords: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = spec.radius + 46 + (i % 3) * 18;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (z < -152) continue; // Keep Northern Java Sea vista open!
    distCoords.push({
      x,
      z,
      w: 16 + (i % 3) * 6,
      h: 9 + (i % 4) * 5,
      d: 14 + ((i + 1) % 3) * 5,
    });
  }
  const distInst = new THREE.InstancedMesh(distBoxGeo, distMat, distCoords.length);
  distCoords.forEach((b, idx) => {
    dummy.position.set(b.x, b.h * 0.5, b.z);
    dummy.rotation.set(0, idx * 0.4, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    distInst.setMatrixAt(idx, dummy.matrix);
    tint.setHSL(0.58, 0.14, 0.42 + (idx % 4) * 0.06);
    distInst.setColorAt(idx, tint);
  });
  distInst.computeBoundingSphere();
  if (distInst.instanceColor) distInst.instanceColor.needsUpdate = true;
  group.add(distInst);
  disposables.push(distBoxGeo, distMat);
}
