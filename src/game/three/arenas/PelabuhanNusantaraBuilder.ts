import * as THREE from 'three';
import { ArenaObstacle, ArenaSpec } from '../../../types/game';
import {
  createAsphaltRoadTexture,
  createBambooWoodTexture,
  createHarborWaterTexture,
  createHazardStripeTexture,
  createIndonesianBillboardTexture,
  createIndustrialLightPoolTexture,
  createPortConcreteTexture,
  createPortLoadingZoneTexture,
  createPortRoughnessMap,
  createShippingContainerTexture,
  createWarehouseCladdingTexture,
} from '../materials';
import { buildCommonCoverObstacle } from './CoverObstacleBuilder';

export interface PelabuhanNusantaraBuildExtras {
  destructibleMeshes: Map<string, THREE.Group>;
  animatedWaterTex: THREE.Texture;
}

export function buildPelabuhanNusantaraEnvironment(
  spec: ArenaSpec,
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): PelabuhanNusantaraBuildExtras {
  const destructibleMeshes = new Map<string, THREE.Group>();

  // 1. Procedural Harbor & Dusk Reflection Textures (SRGBColorSpace + NoColorSpace roughnessMap + maxAnisotropy)
  const concreteTex = createPortConcreteTexture(maxAnisotropy, 30);
  const concreteRoughTex = createPortRoughnessMap(maxAnisotropy, 30);
  const loadingZoneTex = createPortLoadingZoneTexture(maxAnisotropy);
  const roadTexNS = createAsphaltRoadTexture(maxAnisotropy, 1, 18);
  const roadTexEW = createAsphaltRoadTexture(maxAnisotropy, 1, 18);
  const waterTex = createHarborWaterTexture(maxAnisotropy);
  const hazardTex = createHazardStripeTexture(maxAnisotropy);
  const woodTex = createBambooWoodTexture('#8b5a2b', maxAnisotropy);
  const warmPoolTex = createIndustrialLightPoolTexture('251, 191, 36');
  const coolPoolTex = createIndustrialLightPoolTexture('224, 242, 254');

  disposables.push(
    concreteTex,
    concreteRoughTex,
    loadingZoneTex,
    roadTexNS,
    roadTexEW,
    waterTex,
    hazardTex,
    woodTex,
    warmPoolTex,
    coolPoolTex
  );

  const quayEdgeX = 115.5;

  // 2. Vast Concrete Port Terminal Deck (extends West/North/South far past arena radius; drops to sea at East quayEdgeX)
  const portSlabGeo = new THREE.PlaneGeometry(520, 740);
  const portSlabMat = new THREE.MeshPhysicalMaterial({
    map: concreteTex,
    roughnessMap: concreteRoughTex,
    roughness: 0.68,
    metalness: 0.24,
    clearcoat: 0.38,
    clearcoatRoughness: 0.26,
    envMapIntensity: 1.35,
  });
  const portSlab = new THREE.Mesh(portSlabGeo, portSlabMat);
  portSlab.rotation.x = -Math.PI / 2;
  portSlab.position.set(quayEdgeX - 260, 0, 0);
  portSlab.receiveShadow = true;
  group.add(portSlab);
  disposables.push(portSlabGeo, portSlabMat);

  // 3. Twilight Harbor Sea (East side x >= quayEdgeX, reflective water with scrolling ripples)
  const seaGeo = new THREE.PlaneGeometry(680, 820);
  const seaMat = new THREE.MeshPhysicalMaterial({
    map: waterTex,
    roughness: 0.14,
    metalness: 0.62,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.55,
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(quayEdgeX + 336, -0.75, 0);
  seaMesh.receiveShadow = true;
  group.add(seaMesh);
  disposables.push(seaGeo, seaMat);

  // Vertical Seawall Face, Coping Strip & Rubber Mooring Fenders along East Quay
  const seawallMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.85,
    metalness: 0.15,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.52,
    metalness: 0.2,
  });
  const fenderMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.9,
    metalness: 0.08,
  });
  const seawallGeo = new THREE.BoxGeometry(2.6, 2.2, 520);
  const seawall = new THREE.Mesh(seawallGeo, seawallMat);
  seawall.position.set(quayEdgeX - 1.1, -0.5, 0);
  seawall.receiveShadow = true;
  group.add(seawall);

  const quayHazardGeo = new THREE.PlaneGeometry(2.2, 240);
  const quayHazard = new THREE.Mesh(quayHazardGeo, hazardMat);
  quayHazard.rotation.x = -Math.PI / 2;
  quayHazard.position.set(quayEdgeX - 2.6, 0.035, 0);
  group.add(quayHazard);
  disposables.push(seawallMat, hazardMat, fenderMat, seawallGeo, quayHazardGeo);

  // Mooring bollards & black rubber quay fenders along the dock edge
  const bollardGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.95, 10);
  const fenderGeo = new THREE.BoxGeometry(0.55, 1.15, 2.4);
  const bollardCount = 16;
  const bollards = new THREE.InstancedMesh(bollardGeo, fenderMat, bollardCount);
  const fenders = new THREE.InstancedMesh(fenderGeo, fenderMat, bollardCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < bollardCount; i++) {
    const zPos = -105 + i * 14;
    dummy.position.set(quayEdgeX - 1.8, 0.48, zPos);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollards.setMatrixAt(i, dummy.matrix);

    dummy.position.set(quayEdgeX + 0.35, -0.15, zPos + 4);
    dummy.updateMatrix();
    fenders.setMatrixAt(i, dummy.matrix);
  }
  bollards.computeBoundingSphere();
  fenders.computeBoundingSphere();
  group.add(bollards, fenders);
  disposables.push(bollardGeo, fenderGeo);

  // Subtle Sunset Horizon Glow Strip in the far Western sky (sore menjelang malam)
  const sunsetGeo = new THREE.PlaneGeometry(520, 56);
  const sunsetMat = new THREE.MeshBasicMaterial({
    color: 0xea580c,
    transparent: true,
    opacity: 0.24,
    fog: false,
    depthWrite: false,
  });
  const sunsetBand = new THREE.Mesh(sunsetGeo, sunsetMat);
  sunsetBand.position.set(-280, 22, 0);
  sunsetBand.rotation.y = Math.PI / 2;
  group.add(sunsetBand);
  disposables.push(sunsetGeo, sunsetMat);

  // Playable Perimeter Boundary Line (amber-gold industrial border)
  const ringGeo = new THREE.RingGeometry(spec.radius - 1.15, spec.radius + 1.15, 72);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.28,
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

  // Perimeter Industrial Yard Fence Posts & Outer Distant Port Silos/Stacks (never a void)
  buildPerimeterYardBackdrop(spec, quayEdgeX, group, disposables);

  // 4. Concrete Port Roads (Jalan Beton), Crane Rails & Area Bongkar Muat
  buildPortRoadsAndLoadingZone(
    roadTexNS,
    roadTexEW,
    loadingZoneTex,
    group,
    disposables
  );

  // 5. Giant Moored Cargo Ships (Kapal Kargo KM NUSANTARA JAYA + Harbor Feeder Vessel)
  buildCargoShips(quayEdgeX, group, maxAnisotropy, disposables);

  // 6. 3 Towering Ship-to-Shore Quay Cranes + 2 Yard RTG Gantry Cranes
  buildPortCranes(group, maxAnisotropy, disposables);

  // 7. Port Obstacles: Containers, Container Stacks, Warehouses, Industrial Vehicles, Destructibles
  const sharedMats = createSharedPortMaterials(hazardMat, woodTex, disposables);
  for (const obs of spec.obstacles) {
    const useCommon =
      obs.kind === 'pohon_besar' ||
      obs.kind === 'bukit' ||
      obs.kind === 'dinding' ||
      obs.kind === 'rock';
    const built = useCommon
      ? buildCommonCoverObstacle(obs, 0, maxAnisotropy, disposables)
      : buildPortObstacle(obs, sharedMats, maxAnisotropy, disposables);
    group.add(built);
    if (obs.destructible) {
      destructibleMeshes.set(obs.id, built);
    }
  }

  // 8. Port Signage ("PELABUHAN PETI KEMAS NUSANTARA", "AREA BONGKAR MUAT", etc.)
  buildPortSignage(group, maxAnisotropy, disposables);

  // 9. Dusk Industrial Floodlight Towers, PointLights & Wet Concrete / Water Light Pools
  buildIndustrialFloodlights(group, warmPoolTex, coolPoolTex, disposables);

  return {
    destructibleMeshes,
    animatedWaterTex: waterTex,
  };
}

function buildPerimeterYardBackdrop(
  spec: ArenaSpec,
  quayEdgeX: number,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Outer industrial security bollards around the landward arc (clear of East seawall)
  const postCoords: Array<{ x: number; z: number; ry: number }> = [];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const x = Math.cos(a) * (spec.radius + 2.8);
    const z = Math.sin(a) * (spec.radius + 2.8);
    if (x > quayEdgeX - 4) continue;
    postCoords.push({ x, z, ry: -a });
  }
  const postGeo = new THREE.CylinderGeometry(0.45, 0.6, 2.4, 8);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.35 });
  const posts = new THREE.InstancedMesh(postGeo, postMat, postCoords.length);
  postCoords.forEach((p, idx) => {
    dummy.position.set(p.x, 1.2, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    posts.setMatrixAt(idx, dummy.matrix);
  });
  posts.computeBoundingSphere();
  group.add(posts);
  disposables.push(postGeo, postMat);

  // Distant container yard silhouettes & fuel storage tanks outside landward perimeter
  const distBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const distBoxMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.35 });
  const bgCoords: Array<{ x: number; z: number; w: number; h: number; d: number; ry: number; hex: number }> = [];
  const palette = [0x991b1b, 0x075985, 0xb45309, 0x065f46, 0x334155, 0x1e3a8a];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2;
    const dist = spec.radius + 36 + (i % 4) * 16;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    if (x > quayEdgeX - 8) continue;
    bgCoords.push({
      x,
      z,
      w: 14 + (i % 3) * 5,
      h: 7 + (i % 4) * 4.5,
      d: 7 + (i % 2) * 5,
      ry: a + 0.3,
      hex: palette[i % palette.length],
    });
  }
  const bgInst = new THREE.InstancedMesh(distBoxGeo, distBoxMat, bgCoords.length);
  bgCoords.forEach((b, idx) => {
    dummy.position.set(b.x, b.h * 0.5, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    bgInst.setMatrixAt(idx, dummy.matrix);
    tint.setHex(b.hex);
    bgInst.setColorAt(idx, tint);
  });
  bgInst.computeBoundingSphere();
  if (bgInst.instanceColor) bgInst.instanceColor.needsUpdate = true;
  group.add(bgInst);
  disposables.push(distBoxGeo, distBoxMat);

  // Distant coastal Pertamina-style white fuel depot tanks on the SW horizon
  const tankGeo = new THREE.CylinderGeometry(8.5, 8.5, 11, 16);
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.35 });
  for (const t of [
    { x: -165, z: 112 },
    { x: -188, z: 122 },
    { x: -172, z: 138 },
  ]) {
    const mesh = new THREE.Mesh(tankGeo, tankMat);
    mesh.position.set(t.x, 5.5, t.z);
    group.add(mesh);
  }
  disposables.push(tankGeo, tankMat);
}

function buildPortRoadsAndLoadingZone(
  roadTexNS: THREE.CanvasTexture,
  roadTexEW: THREE.CanvasTexture,
  loadingZoneTex: THREE.CanvasTexture,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  const roadMatNS = new THREE.MeshPhysicalMaterial({
    map: roadTexNS,
    roughness: 0.58,
    metalness: 0.14,
    clearcoat: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const roadMatEW = new THREE.MeshPhysicalMaterial({
    map: roadTexEW,
    roughness: 0.58,
    metalness: 0.14,
    clearcoat: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const concreteLaneMat = new THREE.MeshPhysicalMaterial({
    color: 0x333c4a,
    roughness: 0.52,
    metalness: 0.18,
    clearcoat: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const loadingMat = new THREE.MeshPhysicalMaterial({
    map: loadingZoneTex,
    roughness: 0.48,
    metalness: 0.16,
    clearcoat: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  disposables.push(roadMatNS, roadMatEW, concreteLaneMat, loadingMat);

  const addRoad = (x: number, z: number, w: number, l: number, y: number, rotZ: number, mat: THREE.Material) => {
    const geo = new THREE.PlaneGeometry(w, l);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotZ;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    disposables.push(geo);
  };

  // Connected concrete port avenues:
  // East Quay Dock Apron Road (underneath STS cranes)
  addRoad(104, 0, 16, 210, 0.04, 0, roadMatNS);
  // Central N-S Spine & West Ring Road
  addRoad(0, 0, 14, 240, 0.042, 0, roadMatNS);
  addRoad(-100, 0, 13, 190, 0.04, 0, roadMatNS);
  // East-West Cross Haul Roads connecting warehouses, loading plaza & quay
  addRoad(0, -12, 13, 212, 0.045, Math.PI / 2, roadMatEW);
  addRoad(0, -94, 13, 196, 0.043, Math.PI / 2, roadMatEW);
  addRoad(0, 92, 13, 196, 0.043, Math.PI / 2, roadMatEW);
  // Container maze cross corridors
  addRoad(12, 36, 140, 10, 0.038, 0, concreteLaneMat);
  addRoad(12, 63, 140, 9, 0.038, 0, concreteLaneMat);

  // Open Area Bongkar Muat (56m x 52m wide concrete loading plaza centered at (0, -30))
  const lzGeo = new THREE.PlaneGeometry(54, 48);
  const lzMesh = new THREE.Mesh(lzGeo, loadingMat);
  lzMesh.rotation.x = -Math.PI / 2;
  lzMesh.position.set(0, 0.052, -30);
  lzMesh.receiveShadow = true;
  group.add(lzMesh);
  disposables.push(lzGeo);

  // Steel STS Crane Rail Tracks embedded along x = 95 & x = 113
  const railGeo = new THREE.BoxGeometry(0.32, 0.08, 152);
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.9 });
  for (const rx of [95, 113]) {
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(rx, 0.05, 0);
    group.add(rail);
  }
  disposables.push(railGeo, railMat);
}

function buildCargoShips(
  quayEdgeX: number,
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): void {
  // Primary Moored Ocean Container Ship: KM NUSANTARA JAYA
  const ship = new THREE.Group();
  ship.position.set(quayEdgeX + 20, -0.75, -2);

  const hullRedMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.3 });
  const hullNavyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.55 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.25 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.15 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0xfef08a,
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.7,
  });
  const navRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const navGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  disposables.push(hullRedMat, hullNavyMat, deckMat, whiteMat, glassMat, navRedMat, navGreenMat, lampGlowMat);

  // Tapered Ship Hull Extrusion (length ~126m along Z, beam ~24m along X)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-11.5, -52);
  hullShape.lineTo(11.5, -52);
  hullShape.lineTo(12, 30);
  hullShape.lineTo(7.5, 52);
  hullShape.lineTo(0, 64);
  hullShape.lineTo(-7.5, 52);
  hullShape.lineTo(-12, 30);
  hullShape.closePath();

  const lowerHullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 3.4,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.35,
    bevelSegments: 2,
  });
  lowerHullGeo.rotateX(Math.PI / 2);
  const lowerHull = new THREE.Mesh(lowerHullGeo, hullRedMat);
  lowerHull.position.y = 3.2;
  ship.add(lowerHull);

  const upperHullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 5.2,
    bevelEnabled: true,
    bevelThickness: 0.35,
    bevelSize: 0.25,
    bevelSegments: 2,
  });
  upperHullGeo.rotateX(Math.PI / 2);
  const upperHull = new THREE.Mesh(upperHullGeo, hullNavyMat);
  upperHull.position.y = 8.4;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;
  ship.add(upperHull);

  // Main Weather Deck & Cargo Hatch Covers
  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.45, 96), deckMat);
  deckMesh.position.set(0, 8.65, -4);
  ship.add(deckMesh);

  // Ship Nameplate Banner on Portside facing the player dock
  const shipBannerTex = createIndonesianBillboardTexture(
    'KM NUSANTARA JAYA',
    'KAPAL PETI KEMAS INDONESIA',
    '#0f172a',
    '#f59e0b',
    maxAnisotropy
  );
  const shipBannerMat = new THREE.MeshStandardMaterial({ map: shipBannerTex, roughness: 0.4 });
  const shipBanner = new THREE.Mesh(new THREE.PlaneGeometry(24, 3.2), shipBannerMat);
  shipBanner.position.set(-12.32, 6.2, 16);
  shipBanner.rotation.y = -Math.PI / 2;
  ship.add(shipBanner);
  disposables.push(lowerHullGeo, upperHullGeo, shipBannerTex, shipBannerMat);

  // Stacked Containers on Cargo Ship Deck (InstancedMesh)
  const deckContGeo = new THREE.BoxGeometry(3.2, 2.8, 8.6);
  const deckContMat = new THREE.MeshStandardMaterial({ roughness: 0.48, metalness: 0.42 });
  const contColors = [0xdc2626, 0x0284c7, 0x16a34a, 0xd97706, 0x1d4ed8, 0x0f766e, 0xea580c];
  const deckSpots: Array<{ x: number; y: number; z: number; c: number }> = [];
  let idx = 0;
  for (const rowZ of [-20, -9, 2, 13, 24, 35]) {
    for (const colX of [-6.8, -2.3, 2.3, 6.8]) {
      const tiers = ((Math.abs(rowZ) + Math.abs(colX)) % 3) + 1;
      for (let t = 0; t < tiers; t++) {
        deckSpots.push({
          x: colX,
          y: 8.9 + 1.4 + t * 2.85,
          z: rowZ,
          c: contColors[idx % contColors.length],
        });
        idx++;
      }
    }
  }
  const deckConts = new THREE.InstancedMesh(deckContGeo, deckContMat, deckSpots.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  deckSpots.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    deckConts.setMatrixAt(i, dummy.matrix);
    col.setHex(s.c);
    deckConts.setColorAt(i, col);
  });
  deckConts.computeBoundingSphere();
  if (deckConts.instanceColor) deckConts.instanceColor.needsUpdate = true;
  ship.add(deckConts);
  disposables.push(deckContGeo, deckContMat);

  // Aft Bridge Superstructure (Multi-tier white tower, glowing wheelhouse, funnel & radar mast)
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(18.5, 4.4, 14), whiteMat);
  tier1.position.set(0, 11.0, -39);
  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(16.2, 4.0, 11.5), whiteMat);
  tier2.position.set(0, 15.2, -39.5);
  const tier3 = new THREE.Mesh(new THREE.BoxGeometry(14.0, 3.6, 9.2), whiteMat);
  tier3.position.set(0, 19.0, -40);
  const bridgeWings = new THREE.Mesh(new THREE.BoxGeometry(22.5, 2.4, 4.8), whiteMat);
  bridgeWings.position.set(0, 21.8, -38.8);
  const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(19.6, 1.35, 5.0), glassMat);
  bridgeGlass.position.set(0, 22.1, -38.8);

  const funnel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.2, 5.2), hullRedMat);
  funnel.position.set(0, 21.6, -45.5);
  const funnelCap = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.1, 5.4), hullNavyMat);
  funnelCap.position.set(0, 25.0, -45.5);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 9.5, 8), whiteMat);
  mast.position.set(0, 27.5, -39);
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.32, 0.38), whiteMat);
  radarBar.position.set(0, 31.2, -39);
  const portBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), navRedMat);
  portBeacon.position.set(-11.2, 22.8, -38.5);
  const stbdBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), navGreenMat);
  stbdBeacon.position.set(11.2, 22.8, -38.5);
  const mastLight = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), lampGlowMat);
  mastLight.position.set(0, 32.5, -39);

  ship.add(
    tier1,
    tier2,
    tier3,
    bridgeWings,
    bridgeGlass,
    funnel,
    funnelCap,
    mast,
    radarBar,
    portBeacon,
    stbdBeacon,
    mastLight
  );
  group.add(ship);

  // Second Distant Feeder Cargo Ship anchored further out in the harbor
  const farShip = new THREE.Group();
  farShip.position.set(quayEdgeX + 106, -0.75, -102);
  farShip.rotation.y = -0.35;
  const fHull = new THREE.Mesh(new THREE.BoxGeometry(16, 6.5, 76), hullNavyMat);
  fHull.position.y = 3.2;
  const fBridge = new THREE.Mesh(new THREE.BoxGeometry(13, 9.5, 11), whiteMat);
  fBridge.position.set(0, 11.2, -26);
  const fGlass = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.4, 6), glassMat);
  fGlass.position.set(0, 14.2, -23.2);
  const fStacks = new THREE.Mesh(new THREE.BoxGeometry(11, 5.2, 34), hullRedMat);
  fStacks.position.set(0, 9.0, 6);
  const fMastBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), lampGlowMat);
  fMastBeacon.position.set(0, 19.5, -26);
  farShip.add(fHull, fBridge, fGlass, fStacks, fMastBeacon);
  group.add(farShip);
}

function buildPortCranes(
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): void {
  const redSteelMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.58 });
  const whiteSteelMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.45 });
  const yellowSteelMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4, metalness: 0.52 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.72 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const contMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5, metalness: 0.4 });
  disposables.push(redSteelMat, whiteSteelMat, yellowSteelMat, darkSteelMat, lampGlowMat, redBeaconMat, contMat);

  const craneSignTex = createIndonesianBillboardTexture(
    'DEREK PETI KEMAS',
    'PELABUHAN NUSANTARA',
    '#dc2626',
    '#facc15',
    maxAnisotropy
  );
  const craneSignMat = new THREE.MeshStandardMaterial({ map: craneSignTex, roughness: 0.42 });
  disposables.push(craneSignTex, craneSignMat);

  // 3 Towering Ship-to-Shore (STS) Quay Cranes straddling x = 95..113.5 at z = -46, 0, +46
  // Note: Land-side leg pillars at x = 95 match obstacles pn_cr*a/b; waterside legs stand on quay seawall at x = 113.5
  for (const [idx, cz] of [-46, 0, 46].entries()) {
    const sts = new THREE.Group();
    sts.position.set(104.25, 0, cz);

    // 4 Portal Legs (landside x = -9.25 -> world 95; waterside x = +9.25 -> world 113.5; z = ±8)
    for (const lx of [-9.25, 9.25]) {
      for (const lz of [-8, 8]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.85, 22, 1.85), redSteelMat);
        leg.position.set(lx, 11, lz);
        leg.castShadow = true;
        sts.add(leg);
      }
      // Sill beam connecting front/rear bogies along Z
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 18.6), redSteelMat);
      sill.position.set(lx, 0.85, 0);
      sts.add(sill);
    }

    // High Portal Cross-Beams at y = 14m (leaves 13.4m drive-through clearance!) & Top Girder y = 22m
    for (const lz of [-8, 8]) {
      const midBeam = new THREE.Mesh(new THREE.BoxGeometry(20, 1.4, 1.3), whiteSteelMat);
      midBeam.position.set(0, 14.2, lz);
      const topGirder = new THREE.Mesh(new THREE.BoxGeometry(22, 1.8, 1.5), redSteelMat);
      topGirder.position.set(0, 22, lz);
      sts.add(midBeam, topGirder);
    }

    // Long Waterside Boom overhanging Cargo Ship (+34m toward East) & Backreach (-14m West)
    for (const lz of [-3.2, 3.2]) {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(56, 1.4, 1.1), whiteSteelMat);
      boom.position.set(10, 21.8, lz);
      boom.castShadow = true;
      sts.add(boom);

      // Diagonal tension stay cables from apex A-frame (y = 33)
      const apex = new THREE.Mesh(new THREE.BoxGeometry(1.1, 12, 1.1), redSteelMat);
      apex.position.set(9.25, 28, lz);
      const stayFore = new THREE.Mesh(new THREE.BoxGeometry(29.5, 0.25, 0.25), darkSteelMat);
      stayFore.position.set(22.5, 27.6, lz);
      stayFore.rotation.z = -0.37;
      const stayAft = new THREE.Mesh(new THREE.BoxGeometry(24, 0.25, 0.25), darkSteelMat);
      stayAft.position.set(-1.5, 27.6, lz);
      stayAft.rotation.z = 0.48;
      sts.add(apex, stayFore, stayAft);
    }

    // Machinery House & Apex Warning Beacon
    const machHouse = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.4, 7.6), whiteSteelMat);
    machHouse.position.set(-10.5, 24.4, 0);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), redBeaconMat);
    beacon.position.set(9.25, 34.4, 0);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, 0.3), craneSignMat);
    banner.position.set(0, 15.8, -8.5);
    const banner2 = banner.clone();
    banner2.position.set(0, 15.8, 8.5);
    sts.add(machHouse, beacon, banner, banner2);

    // Trolley Cab + Suspended Container over Dock / Ship
    const trolleyX = idx === 1 ? 18 : 24;
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.0, 6.8), yellowSteelMat);
    trolley.position.set(trolleyX, 20.4, 0);
    const cableGeo = new THREE.CylinderGeometry(0.08, 0.08, 6.2, 6);
    disposables.push(cableGeo);
    for (const cx of [-1.4, 1.4]) {
      for (const czOff of [-2.4, 2.4]) {
        const cable = new THREE.Mesh(cableGeo, darkSteelMat);
        cable.position.set(trolleyX + cx, 17.2, czOff);
        sts.add(cable);
      }
    }
    const spreader = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 6.4), yellowSteelMat);
    spreader.position.set(trolleyX, 14.0, 0);
    const hangingCont = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 8.8), contMat);
    hangingCont.position.set(trolleyX, 12.3, 0);
    sts.add(trolley, spreader, hangingCont);

    // Boom Floodlights glowing downward
    for (const fx of [-2, 14, 28]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 1.8), lampGlowMat);
      lamp.position.set(fx, 20.9, 0);
      sts.add(lamp);
    }

    group.add(sts);
  }

  // 2 Yellow Yard RTG Cranes straddling container stacks at (0, 52) & (48, -42)
  for (const rtgPos of [
    { x: 0, z: 52 },
    { x: 48, z: -42 },
  ]) {
    const rtg = new THREE.Group();
    rtg.position.set(rtgPos.x, 0, rtgPos.z);

    // 4 Portal Columns tucked safely at ±6.0m X, ±2.5m Z (inside stack width so lanes stay clear!)
    for (const sx of [-6.0, 6.0]) {
      for (const sz of [-2.55, 2.55]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 13.5, 0.95), yellowSteelMat);
        col.position.set(sx, 6.75, sz);
        col.castShadow = true;
        rtg.add(col);
      }
    }
    // Overhead Girder Bridge + Yellow Hoist Trolley
    for (const sz of [-2.55, 2.55]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.25, 1.05), yellowSteelMat);
      beam.position.set(0, 13.6, sz);
      rtg.add(beam);
    }
    const rtgCab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.6, 3.8), darkSteelMat);
    rtgCab.position.set(-1.5, 12.6, 0);
    const rtgLamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 1.4), lampGlowMat);
    rtgLamp.position.set(2.5, 12.9, 0);
    rtg.add(rtgCab, rtgLamp);
    group.add(rtg);
  }
}

interface PortMaterials {
  darkSteelMat: THREE.MeshStandardMaterial;
  concreteMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  whiteMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
  yellowIndMat: THREE.MeshStandardMaterial;
  orangeMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  amberGlowMat: THREE.MeshBasicMaterial;
}

function createSharedPortMaterials(
  hazardMat: THREE.MeshStandardMaterial,
  woodTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): PortMaterials {
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.68 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.82, metalness: 0.1 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const yellowIndMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.35 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.25,
    roughness: 0.16,
    metalness: 0.8,
  });
  const amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  disposables.push(
    darkSteelMat,
    concreteMat,
    woodMat,
    whiteMat,
    tireMat,
    yellowIndMat,
    orangeMat,
    glassMat,
    amberGlowMat
  );

  return {
    darkSteelMat,
    concreteMat,
    hazardMat,
    woodMat,
    whiteMat,
    tireMat,
    yellowIndMat,
    orangeMat,
    glassMat,
    amberGlowMat,
  };
}

function buildPortObstacle(
  obs: ArenaObstacle,
  mats: PortMaterials,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, 0, obs.z);
  g.rotation.y = obs.rotationY || 0;

  if (obs.kind === 'container' || obs.kind === 'container_stack') {
    const tiers = obs.kind === 'container_stack' ? (obs.height > 7.5 ? 3 : 2) : 1;
    const tierH = obs.height / tiers;
    const palette = [obs.color || '#dc2626', '#0284c7', '#d97706', '#047857', '#1d4ed8'];
    const labels = [obs.label || 'NUSANTARA LINE', 'GARUDA CARGO', 'PALUHOMBO EXPRESS'];

    for (let t = 0; t < tiers; t++) {
      const hex = t === 0 ? obs.color || '#dc2626' : palette[(Math.abs(Math.round(obs.x)) + t) % palette.length];
      const tex = createShippingContainerTexture(hex, labels[t % labels.length], maxAnisotropy);
      const contMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.44,
        metalness: 0.48,
      });
      disposables.push(tex, contMat);

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width, tierH - 0.08, obs.depth),
        contMat
      );
      box.position.y = t * tierH + tierH * 0.5;
      box.castShadow = true;
      box.receiveShadow = true;
      g.add(box);

      // Steel corner casting frames + door lock bars on ends
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width + 0.12, 0.22, obs.depth + 0.12),
        mats.darkSteelMat
      );
      frame.position.y = t * tierH + 0.12;
      g.add(frame);

      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, tierH, obs.depth + 0.08),
          mats.darkSteelMat
        );
        post.position.set(sx * (obs.width * 0.5 - 0.14), t * tierH + tierH * 0.5, 0);
        g.add(post);
      }
    }
  } else if (obs.kind === 'gudang_pelabuhan') {
    // Large Indonesian Port Warehouse (concrete apron, ribbed steel siding, pitched roof, floodlight bays)
    const wallTex = createWarehouseCladdingTexture('#cbd5e1', '#f59e0b', maxAnisotropy);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.65, metalness: 0.28 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#475569',
      roughness: 0.48,
      metalness: 0.45,
    });
    disposables.push(wallTex, wallMat, roofMat);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 1.2, 0.65, obs.depth + 1.2),
      mats.concreteMat
    );
    plinth.position.y = 0.325;
    plinth.receiveShadow = true;
    g.add(plinth);

    const mainH = obs.height - 2.6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, mainH, obs.depth), wallMat);
    body.position.y = 0.65 + mainH * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Pitched industrial gable roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(obs.width, obs.depth) * 0.72, 3.2, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(obs.width / Math.max(obs.width, obs.depth), 1, obs.depth / Math.max(obs.width, obs.depth));
    roof.position.y = 0.65 + mainH + 1.5;
    roof.castShadow = true;
    g.add(roof);

    // Dock canopy + amber wall lamps along East-facing side
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, obs.depth * 0.86), mats.darkSteelMat);
    canopy.position.set(obs.width * 0.5 + 1.0, 5.2, 0);
    g.add(canopy);
    for (const sz of [-obs.depth * 0.26, obs.depth * 0.26]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 1.4), mats.amberGlowMat);
      lamp.position.set(obs.width * 0.5 + 0.35, 5.0, sz);
      g.add(lamp);
    }

    if (obs.label) {
      const signTex = createIndonesianBillboardTexture(
        obs.label,
        'KAWASAN PABEAN · PELABUHAN NUSANTARA',
        '#1e293b',
        '#f59e0b',
        maxAnisotropy
      );
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
      disposables.push(signTex, signMat);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, obs.depth * 0.75), signMat);
      board.position.set(obs.width * 0.5 + 0.2, 7.2, 0);
      g.add(board);
    }
  } else if (obs.kind === 'kendaraan_industri') {
    // Detailed 3D Industrial Port Vehicles: Forklift, Reach Stacker, or Container Head-Truck Trailer
    const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.42, 12);
    wheelGeo.rotateX(Math.PI / 2);
    disposables.push(wheelGeo);

    if (obs.id === 'pn_ind3') {
      // Heavy Port Forklift
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.65, 2.2), mats.yellowIndMat);
      body.position.set(-0.5, 1.25, 0);
      body.castShadow = true;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 2.1), mats.darkSteelMat);
      counter.position.set(-1.9, 1.25, 0);
      const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 1.9), mats.darkSteelMat);
      cabRoof.position.set(-0.5, 2.85, 0);
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.6, 1.5), mats.darkSteelMat);
      mast.position.set(1.25, 2.0, 0);
      mast.castShadow = true;
      const fork = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 1.3), mats.darkSteelMat);
      fork.position.set(2.05, 0.45, 0);
      const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 1.5), mats.woodMat);
      pallet.position.set(2.05, 1.12, 0);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), mats.amberGlowMat);
      beacon.position.set(-0.5, 3.05, 0);
      g.add(body, counter, cabRoof, mast, fork, pallet, beacon);
    } else if (obs.id === 'pn_ind4') {
      // Reach Stacker Container Handler
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.6, 3.0), mats.orangeMat);
      chassis.position.set(-0.4, 1.3, 0);
      chassis.castShadow = true;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.8, 2.1), mats.glassMat);
      cab.position.set(0.8, 2.7, 0);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.9, 1.2), mats.darkSteelMat);
      boom.position.set(0.6, 3.8, 0);
      boom.rotation.z = 0.34;
      boom.castShadow = true;
      const spreader = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 3.4), mats.yellowIndMat);
      spreader.position.set(3.4, 4.7, 0);
      g.add(chassis, cab, boom, spreader);
    } else {
      // Container Yard Terminal Tractor + Flatbed Trailer
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.45, 2.8), mats.yellowIndMat);
      cab.position.set(3.2, 1.75, 0);
      cab.castShadow = true;
      const wind = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, 2.5), mats.glassMat);
      wind.position.set(4.65, 2.15, 0);
      const flatbed = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 3.1), mats.darkSteelMat);
      flatbed.position.set(-1.6, 1.05, 0);
      const cargoTex = createShippingContainerTexture(obs.id === 'pn_ind1' ? '#0284c7' : '#dc2626', 'CARGO', maxAnisotropy);
      const cargoMat = new THREE.MeshStandardMaterial({ map: cargoTex, roughness: 0.48, metalness: 0.4 });
      disposables.push(cargoTex, cargoMat);
      const trailerBox = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.35, 2.7), cargoMat);
      trailerBox.position.set(-1.7, 2.45, 0);
      trailerBox.castShadow = true;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), mats.amberGlowMat);
      beacon.position.set(3.2, 3.12, 0);
      g.add(cab, wind, flatbed, trailerBox, beacon);
    }

    for (const wx of [-obs.width * 0.34, 0, obs.width * 0.34]) {
      for (const wz of [-obs.depth * 0.42, obs.depth * 0.42]) {
        const w = new THREE.Mesh(wheelGeo, mats.tireMat);
        w.position.set(wx, 0.56, wz);
        g.add(w);
      }
    }
  } else if (obs.kind === 'derek_pelabuhan') {
    // Low yellow/black hazard collision collar at the STS crane's land-side pier foot
    const collar = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.35, 1.5, obs.depth + 0.35), mats.hazardMat);
    collar.position.y = 0.75;
    collar.castShadow = true;
    g.add(collar);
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
      const band = new THREE.Mesh(new THREE.BoxGeometry(p.s + 0.08, 0.2, p.s + 0.08), mats.darkSteelMat);
      band.position.set(p.x, p.y, p.z);
      band.rotation.y = p.ry;
      g.add(crate, band);
    }
  } else if (obs.kind === 'destructible_roadblock') {
    const alongX = obs.width >= obs.depth;
    const span = alongX ? obs.width : obs.depth;
    const count = Math.max(3, Math.round(span / 2.2));
    for (let i = 0; i < count; i++) {
      const off = -span * 0.38 + (i / (count - 1)) * span * 0.76;
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 1.85 : 1.0, 1.35, alongX ? 1.0 : 1.85),
        i % 2 === 0 ? mats.orangeMat : mats.whiteMat
      );
      seg.position.set(alongX ? off : 0, 0.68, alongX ? 0 : off);
      seg.castShadow = true;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 1.9 : 1.04, 0.28, alongX ? 1.04 : 1.9),
        mats.hazardMat
      );
      stripe.position.set(alongX ? off : 0, 1.15, alongX ? 0 : off);
      g.add(seg, stripe);
    }
  } else {
    // Concrete quay seawall curb / Jersey barrier
    const wall = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), mats.concreteMat);
    wall.position.y = obs.height * 0.5;
    wall.castShadow = true;
    wall.receiveShadow = true;
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.2, 0.32, obs.depth + 0.2),
      mats.hazardMat
    );
    cap.position.y = obs.height + 0.14;
    g.add(wall, cap);
  }

  return g;
}

function buildPortSignage(
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): void {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
  disposables.push(frameMat);

  const signs = [
    {
      x: 0,
      z: -62,
      ry: 0,
      headline: 'PELABUHAN NUSANTARA',
      subline: 'TERMINAL PETI KEMAS & BONGKAR MUAT',
      bg: '#0f172a',
      accent: '#f59e0b',
    },
    {
      x: 84,
      z: -24,
      ry: -Math.PI / 2,
      headline: 'DERMAGA KAPAL KARGO',
      subline: 'AREA DEREK PETI KEMAS · HATI-HATI',
      bg: '#7f1d1d',
      accent: '#facc15',
    },
    {
      x: -52,
      z: -18,
      ry: Math.PI / 2,
      headline: 'JALUR GUDANG & BEA CUKAI',
      subline: 'KECEPATAN TERBATAS · SDN PALUHOMBO 02',
      bg: '#065f46',
      accent: '#facc15',
    },
  ];

  for (const s of signs) {
    const tex = createIndonesianBillboardTexture(s.headline, s.subline, s.bg, s.accent, maxAnisotropy);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
    disposables.push(tex, faceMat);

    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.ry;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 6.8, 8), frameMat);
    pole.position.y = 3.4;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(9.0, 4.2, 0.38), frameMat);
    frame.position.y = 7.8;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 3.7), faceMat);
    front.position.set(0, 7.8, 0.21);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 3.7), faceMat);
    back.position.set(0, 7.8, -0.21);
    back.rotation.y = Math.PI;
    g.add(pole, frame, front, back);
    group.add(g);
  }
}

function buildIndustrialFloodlights(
  group: THREE.Group,
  warmPoolTex: THREE.CanvasTexture,
  coolPoolTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): void {
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.78 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
  const warmBulbMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const coolBulbMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const warmPoolMat = new THREE.MeshBasicMaterial({
    map: warmPoolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.85,
  });
  const coolPoolMat = new THREE.MeshBasicMaterial({
    map: coolPoolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.75,
  });
  disposables.push(mastMat, housingMat, warmBulbMat, coolBulbMat, warmPoolMat, coolPoolMat);

  const towers: Array<{ x: number; z: number; ry: number; warm: boolean; light: boolean }> = [
    { x: -30, z: -56, ry: -0.7, warm: true, light: true },
    { x: 30, z: -56, ry: 0.7, warm: false, light: false },
    { x: -56, z: -12, ry: Math.PI / 2, warm: true, light: true },
    { x: 86, z: -6, ry: -Math.PI / 2, warm: false, light: true },
    { x: -54, z: 46, ry: Math.PI * 0.75, warm: true, light: false },
    { x: 74, z: 48, ry: -Math.PI * 0.75, warm: true, light: true },
  ];

  const poolGeo = new THREE.PlaneGeometry(34, 34);
  disposables.push(poolGeo);

  for (const t of towers) {
    const tower = new THREE.Group();
    tower.position.set(t.x, 0, t.z);
    tower.rotation.y = t.ry;

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 1.5), housingMat);
    base.position.y = 0.7;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 15.5, 8), mastMat);
    pole.position.y = 8.4;
    pole.castShadow = true;

    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 0.32), mastMat);
    crossbar.position.y = 16.2;

    for (const bx of [-1.6, -0.55, 0.55, 1.6]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.45), housingMat);
      head.position.set(bx, 16.55, 0.15);
      head.rotation.x = 0.35;
      const bulb = new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.42),
        t.warm ? warmBulbMat : coolBulbMat
      );
      bulb.position.set(bx, 16.46, 0.4);
      bulb.rotation.x = 0.35;
      tower.add(head, bulb);
    }

    tower.add(base, pole, crossbar);
    group.add(tower);

    // Subtle ground light pool reflection on wet harbor concrete
    const pool = new THREE.Mesh(poolGeo, t.warm ? warmPoolMat : coolPoolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(t.x + Math.sin(t.ry) * 8, 0.062, t.z + Math.cos(t.ry) * 8);
    group.add(pool);

    // Real PointLights on 4 primary floodlight towers for warm/cool dusk PBR specular sheen
    if (t.light) {
      const pt = new THREE.PointLight(t.warm ? 0xf59e0b : 0xbae6fd, 36, 68, 1.35);
      pt.position.set(t.x + Math.sin(t.ry) * 3, 14.5, t.z + Math.cos(t.ry) * 3);
      group.add(pt);
    }
  }

  // Harbor water specular light pools beneath Cargo Ship & STS Cranes
  for (const wp of [
    { x: 120, z: -46, warm: true },
    { x: 120, z: 0, warm: false },
    { x: 120, z: 46, warm: true },
    { x: 148, z: -12, warm: true },
  ]) {
    const wPool = new THREE.Mesh(poolGeo, wp.warm ? warmPoolMat : coolPoolMat);
    wPool.rotation.x = -Math.PI / 2;
    wPool.position.set(wp.x, -0.71, wp.z);
    group.add(wPool);
  }
}
