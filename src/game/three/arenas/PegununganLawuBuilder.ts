import * as THREE from 'three';
import { ArenaObstacle, ArenaSpec } from '../../../types/game';
import {
  LAWU_ALL_SEGMENTS,
  LAWU_MAIN_ROAD_NORTH_WAYPOINTS,
  LAWU_MAIN_ROAD_WAYPOINTS,
  LAWU_PARKING_CENTER,
  LAWU_PLANTATION_TRAIL_WAYPOINTS,
  LAWU_ROCKY_SHORTCUT_WAYPOINTS,
  LAWU_VALLEY_BYPASS_WAYPOINTS,
  getLawuSurfaceType,
  getLawuTerrainHeight,
} from '../../../data/mountainTerrain';
import { buildCommonCoverObstacle, isCommonCoverKind } from './CoverObstacleBuilder';
import {
  createBambooWoodTexture,
  createCorrugatedTexture,
  createGentengRoofTexture,
  createIndonesianBillboardTexture,
  createMountainRoadTexture,
  createMountainTerrainTexture,
  createParkingLotTexture,
  createRiverWaterTexture,
  createRockyTrailTexture,
  createTeaPlantationTexture,
  createVolumetricMistTexture,
} from '../materials';

export interface LawuMistLayer {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
}

export interface LawuBuildExtras {
  destructibleMeshes: Map<string, THREE.Group>;
  animatedWaterTex: THREE.Texture;
  mistLayers: LawuMistLayer[];
}

function buildTerrainPathRibbon(
  waypoints: Array<{ x: number; z: number }>,
  width: number,
  yOffset: number,
  material: THREE.Material,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  if (waypoints.length < 2) return;

  // Resample waypoints smoothly every ~4.5m so the road ribbon hugs the terrain contour 1:1
  const sampled: Array<{ x: number; z: number; dist: number }> = [];
  let totalDist = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(segLen / 4.2));
    for (let s = 0; s < (i === waypoints.length - 2 ? steps + 1 : steps); s++) {
      const t = s / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (sampled.length > 0) {
        const prev = sampled[sampled.length - 1];
        totalDist += Math.hypot(x - prev.x, z - prev.z);
      }
      sampled.push({ x, z, dist: totalDist });
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = width * 0.5;

  for (let i = 0; i < sampled.length; i++) {
    const cur = sampled[i];
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Perpendicular vector in XZ
    const nx = -tz;
    const nz = tx;

    const lx = cur.x + nx * halfW;
    const lz = cur.z + nz * halfW;
    const rx = cur.x - nx * halfW;
    const rz = cur.z - nz * halfW;

    const ly = getLawuTerrainHeight(lx, lz) + yOffset;
    const ry = getLawuTerrainHeight(rx, rz) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);
    const vCoord = cur.dist / 14;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < sampled.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  group.add(mesh);
  disposables.push(geo);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function isClearForVegetation(x: number, z: number, spec: ArenaSpec): boolean {
  if (Math.hypot(x - LAWU_PARKING_CENTER.x, z - LAWU_PARKING_CENTER.z) < LAWU_PARKING_CENTER.radius + 5) {
    return false;
  }
  if (Math.abs(z - 18) < 12 && x > -90 && x < 100) {
    return false;
  }
  for (const seg of LAWU_ALL_SEGMENTS) {
    if (distToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz) < seg.halfWidth + 4.5) {
      return false;
    }
  }
  for (const obs of spec.obstacles) {
    if (Math.hypot(x - obs.x, z - obs.z) < Math.max(obs.width, obs.depth) * 0.6 + 4.5) {
      return false;
    }
  }
  for (const sp of spec.spawnPoints) {
    if (Math.hypot(x - sp.x, z - sp.z) < 9) return false;
  }
  return true;
}

export function buildPegununganLawuEnvironment(
  spec: ArenaSpec,
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): LawuBuildExtras {
  const destructibleMeshes = new Map<string, THREE.Group>();
  const mistLayers: LawuMistLayer[] = [];

  // 1. Procedural Mountain Textures
  const terrainTex = createMountainTerrainTexture(maxAnisotropy, 30);
  const roadTex = createMountainRoadTexture(maxAnisotropy, 1);
  const trailTex = createRockyTrailTexture(maxAnisotropy, 1);
  const parkingTex = createParkingLotTexture(maxAnisotropy);
  const teaTex = createTeaPlantationTexture(maxAnisotropy);
  const waterTex = createRiverWaterTexture(maxAnisotropy);
  const woodTex = createBambooWoodTexture('#7c5330', maxAnisotropy);
  const gentengTex = createGentengRoofTexture(maxAnisotropy);
  const metalTex = createCorrugatedTexture('#475569', maxAnisotropy);
  const mistTex = createVolumetricMistTexture();

  disposables.push(
    terrainTex,
    roadTex,
    trailTex,
    parkingTex,
    teaTex,
    waterTex,
    woodTex,
    gentengTex,
    metalTex,
    mistTex
  );

  // 2. Contoured Mountain Terrain Mesh (matches getLawuTerrainHeight 1:1!)
  const terrainSpan = spec.radius * 3.1;
  const segs = 136;
  const terrainGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colorArray = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const h = getLawuTerrainHeight(vx, vz);
    posAttr.setY(i, h);

    const surf = getLawuSurfaceType(vx, vz, h);
    if (surf === 'mud_stream') {
      cTmp.setHex(0x4b5563);
    } else if (surf === 'rocky') {
      cTmp.setHex(0x6b6358);
    } else if (surf === 'dirt') {
      cTmp.setHex(0x785f42);
    } else if (surf === 'asphalt') {
      cTmp.setHex(0x525866);
    } else if (h > 13.5 || Math.hypot(vx, vz) > spec.radius + 6) {
      // High volcanic alpine ridge tint
      cTmp.setHex(0x4b6346);
    } else {
      cTmp.setHex(0x688f4e);
    }
    colorArray[i * 3] = cTmp.r;
    colorArray[i * 3 + 1] = cTmp.g;
    colorArray[i * 3 + 2] = cTmp.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // Subtle Perimeter Boundary Guide Posts (following terrain height around radius = 138m)
  const postGeo = new THREE.CylinderGeometry(0.28, 0.34, 1.8, 8);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  const boundaryCount = 60;
  const boundaryPosts = new THREE.InstancedMesh(postGeo, postMat, boundaryCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < boundaryCount; i++) {
    const a = (i / boundaryCount) * Math.PI * 2;
    const px = Math.cos(a) * spec.radius;
    const pz = Math.sin(a) * spec.radius;
    const py = getLawuTerrainHeight(px, pz);
    dummy.position.set(px, py + 0.85, pz);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    boundaryPosts.setMatrixAt(i, dummy.matrix);
  }
  boundaryPosts.computeBoundingSphere();
  group.add(boundaryPosts);
  disposables.push(postGeo, postMat);

  // 3. Winding Mountain Asphalt Road & Dirt/Rocky Shortcut Ribbons
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.85,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const trailMat = new THREE.MeshStandardMaterial({
    map: trailTex,
    roughness: 0.95,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(roadMat, trailMat);

  buildTerrainPathRibbon(LAWU_MAIN_ROAD_WAYPOINTS, 13.0, 0.1, roadMat, group, disposables);
  buildTerrainPathRibbon(LAWU_MAIN_ROAD_NORTH_WAYPOINTS, 13.0, 0.1, roadMat, group, disposables);
  buildTerrainPathRibbon(LAWU_ROCKY_SHORTCUT_WAYPOINTS, 9.2, 0.08, trailMat, group, disposables);
  buildTerrainPathRibbon(LAWU_PLANTATION_TRAIL_WAYPOINTS, 9.2, 0.08, trailMat, group, disposables);
  buildTerrainPathRibbon(LAWU_VALLEY_BYPASS_WAYPOINTS, 10.0, 0.08, trailMat, group, disposables);

  // 4. Mountain Gorge Stream (Sungai Jurang Lawu along z = 18)
  const streamGeo = new THREE.PlaneGeometry(210, 12);
  const streamMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    roughness: 0.16,
    metalness: 0.42,
    transparent: true,
    opacity: 0.86,
  });
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.rotation.x = -Math.PI / 2;
  streamMesh.position.set(14, -1.65, 18);
  streamMesh.receiveShadow = true;
  group.add(streamMesh);
  disposables.push(streamGeo, streamMat);

  // Gorge stream boulders (InstancedMesh seated on terrain)
  const gorgeRockGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const gorgeRockMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
  const streamRocks: Array<{ x: number; z: number; s: number }> = [];
  for (let i = 0; i < 36; i++) {
    const rx = -72 + i * 4.5 + ((i * 3) % 3);
    if (Math.abs(rx - 12) < 9) continue; // Keep clear of bridge piers
    const rz = 18 + (i % 2 === 0 ? -5.5 : 5.5) + Math.sin(i) * 1.4;
    streamRocks.push({ x: rx, z: rz, s: 0.7 + (i % 4) * 0.25 });
  }
  const streamRockInst = new THREE.InstancedMesh(gorgeRockGeo, gorgeRockMat, streamRocks.length);
  streamRocks.forEach((sr, idx) => {
    const sy = getLawuTerrainHeight(sr.x, sr.z);
    dummy.position.set(sr.x, sy + 0.3 * sr.s, sr.z);
    dummy.rotation.set(idx * 0.4, idx * 0.8, 0);
    dummy.scale.set(sr.s * 1.25, sr.s * 0.72, sr.s);
    dummy.updateMatrix();
    streamRockInst.setMatrixAt(idx, dummy.matrix);
  });
  streamRockInst.computeBoundingSphere();
  group.add(streamRockInst);
  disposables.push(gorgeRockGeo, gorgeRockMat);

  // 5. Jembatan Jurang Lawu (Steel-Truss Mountain Bridge spanning z=2..34 at x=12, y=6.2)
  for (const br of spec.bridges || []) {
    const brgGrp = new THREE.Group();
    brgGrp.position.set(br.x, 0, br.z);

    const deckMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.84 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.38, metalness: 0.72 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
    disposables.push(deckMat, steelMat, concreteMat);

    // Asphalt bridge deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(br.length, 0.55, br.width), deckMat);
    deck.position.y = br.deckHeight - 0.27;
    deck.castShadow = true;
    deck.receiveShadow = true;
    brgGrp.add(deck);

    // Twin heavy concrete abutments anchored deep into gorge walls
    for (const sz of [-1, 1]) {
      const abut = new THREE.Mesh(new THREE.BoxGeometry(br.length + 1.2, 10, 4.2), concreteMat);
      abut.position.set(0, br.deckHeight - 5.1, sz * (br.width * 0.5 - 1.5));
      abut.castShadow = true;
      abut.receiveShadow = true;
      brgGrp.add(abut);
    }

    // Steel truss side walls + overhead portal arches
    const sideX = br.length * 0.5 - 0.35;
    for (const sx of [-1, 1]) {
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, br.width - 2), steelMat);
      topChord.position.set(sx * sideX, br.deckHeight + 3.4, 0);
      topChord.castShadow = true;
      brgGrp.add(topChord);

      const guardRail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.95, br.width), concreteMat);
      guardRail.position.set(sx * sideX, br.deckHeight + 0.45, 0);
      brgGrp.add(guardRail);

      for (let zOff = -12; zOff <= 12; zOff += 6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.6, 0.4), steelMat);
        post.position.set(sx * sideX, br.deckHeight + 1.7, zOff);
        post.castShadow = true;
        brgGrp.add(post);
      }
    }

    // Overhead bridge truss crossbeams
    for (let zOff = -12; zOff <= 12; zOff += 8) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(br.length - 0.4, 0.38, 0.45), steelMat);
      cross.position.set(0, br.deckHeight + 3.45, zOff);
      brgGrp.add(cross);
    }

    group.add(brgGrp);
  }

  // 6. Area Parkir Wisata Cemoro (Open Paved Plateau at (-50, -56, y=10.2))
  const parkPlazaGeo = new THREE.CylinderGeometry(LAWU_PARKING_CENTER.radius, LAWU_PARKING_CENTER.radius + 1, 0.32, 32);
  const parkPlazaMat = new THREE.MeshStandardMaterial({
    map: parkingTex,
    roughness: 0.85,
    metalness: 0.06,
  });
  const parkPlaza = new THREE.Mesh(parkPlazaGeo, parkPlazaMat);
  parkPlaza.position.set(LAWU_PARKING_CENTER.x, LAWU_PARKING_CENTER.y - 0.08, LAWU_PARKING_CENTER.z);
  parkPlaza.receiveShadow = true;
  group.add(parkPlaza);
  disposables.push(parkPlazaGeo, parkPlazaMat);

  // Scenic Wooden Overlook Guardrail along North-West rim of Tourist Parking
  const railWoodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
  disposables.push(railWoodMat);
  for (let i = 0; i < 8; i++) {
    const ang = Math.PI * 0.9 + i * 0.22;
    const rx = LAWU_PARKING_CENTER.x + Math.cos(ang) * (LAWU_PARKING_CENTER.radius - 0.6);
    const rz = LAWU_PARKING_CENTER.z + Math.sin(ang) * (LAWU_PARKING_CENTER.radius - 0.6);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.3, 0.32), railWoodMat);
    post.position.set(rx, LAWU_PARKING_CENTER.y + 0.65, rz);
    post.castShadow = true;
    group.add(post);
  }

  // 7. Indonesian Mountain Signage & Hairpin Chevron Warnings (Papan Rambu & Wisata)
  const addMountainSign = (
    x: number,
    z: number,
    rotY: number,
    headline: string,
    subline: string,
    bgHex: string,
    accentHex: string,
    w = 7.2,
    h = 3.2
  ) => {
    const y = getLawuTerrainHeight(x, z);
    const tex = createIndonesianBillboardTexture(headline, subline, bgHex, accentHex, maxAnisotropy);
    disposables.push(tex);
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
    disposables.push(poleMat);
    for (const sx of [-w * 0.34, w * 0.34]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.4, 8), poleMat);
      p.position.set(sx, 2.2, 0);
      p.castShadow = true;
      grp.add(p);
    }

    const boardMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 });
    disposables.push(boardMat);
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.24), boardMat);
    board.position.y = 3.9;
    board.castShadow = true;
    grp.add(board);

    group.add(grp);
  };

  addMountainSign(-104, 52, 1.1, 'TIKUNGAN TAJAM', 'KURANGI KECEPATAN · LAWU', '#991b1b', '#facc15');
  addMountainSign(79, -4, -0.9, 'AWAS JURANG & TEBING', 'JALUR SEMPIT KE PUNCAK', '#991b1b', '#facc15');
  addMountainSign(20, -96, 0.15, 'PUNCAK LAWU 1.980 MDPL', 'JATENG – JATIM · PALUHOMBO', '#065f46', '#facc15', 8.4, 3.6);
  addMountainSign(-62, -40, 0.65, 'PARKIR WISATA CEMORO', 'AREA ISTIRAHAT & PANTAU', '#1e3a8a', '#38bdf8', 7.4, 3.2);

  // 8. Mountain Obstacles Seated on Terrain Height (tebing, perkebunan, pos_wisata, batu_gunung, destructibles)
  const cliffMat = new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.94, metalness: 0.05 });
  const cliffMossMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.9 });
  const woodWallMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ map: gentengTex, roughness: 0.72 });
  const teaMat = new THREE.MeshStandardMaterial({ map: teaTex, roughness: 0.88 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
  const zincMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.5, metalness: 0.55 });
  disposables.push(cliffMat, cliffMossMat, woodWallMat, roofMat, teaMat, stoneMat, zincMat);

  for (const obs of spec.obstacles) {
    const groundY = getLawuTerrainHeight(obs.x, obs.z);
    const og = isCommonCoverKind(obs.kind)
      ? buildCommonCoverObstacle(obs, groundY, maxAnisotropy, disposables)
      : buildLawuObstacle(obs, groundY, {
          cliffMat,
          cliffMossMat,
          woodWallMat,
          roofMat,
          teaMat,
          stoneMat,
          zincMat,
          maxAnisotropy,
          disposables,
        });
    group.add(og);
    if (obs.destructible) {
      destructibleMeshes.set(obs.id, og);
    }
  }

  // 9. Hutan Pinus (InstancedMesh ~160 tall Indonesian Pinus merkusii trees across slopes)
  const pinePositions: Array<{ x: number; z: number; s: number }> = [];
  for (let i = 0; i < 380 && pinePositions.length < 165; i++) {
    // Deterministic golden-angle phyllotaxis across the entire mountain basin
    const rad = 18 + Math.sqrt((i + 1) / 380) * (spec.radius + 36);
    const ang = i * 2.3999632;
    const px = Math.cos(ang) * rad;
    const pz = Math.sin(ang) * rad;
    if (!isClearForVegetation(px, pz, spec)) continue;
    // Skip very dense cliff obstacle footprints
    pinePositions.push({
      x: px,
      z: pz,
      s: 0.82 + ((i * 7) % 10) * 0.045,
    });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 5.2, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.95 });
  const coneLowGeo = new THREE.ConeGeometry(2.65, 5.2, 7);
  const coneTopGeo = new THREE.ConeGeometry(1.9, 4.4, 7);
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.88 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pinePositions.length);
  const conesLow = new THREE.InstancedMesh(coneLowGeo, pineLeafMat, pinePositions.length);
  const conesTop = new THREE.InstancedMesh(coneTopGeo, pineLeafMat, pinePositions.length);
  const tint = new THREE.Color();

  pinePositions.forEach((p, idx) => {
    const py = getLawuTerrainHeight(p.x, p.z);
    dummy.position.set(p.x, py + 2.5 * p.s, p.z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(p.s, p.s, p.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, py + 6.2 * p.s, p.z);
    dummy.updateMatrix();
    conesLow.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, py + 9.2 * p.s, p.z);
    dummy.updateMatrix();
    conesTop.setMatrixAt(idx, dummy.matrix);

    tint.setHSL(0.36 + (idx % 4) * 0.012, 0.52, 0.22 + (idx % 5) * 0.025);
    conesLow.setColorAt(idx, tint);
    conesTop.setColorAt(idx, tint);
  });

  trunks.computeBoundingSphere();
  conesLow.computeBoundingSphere();
  conesTop.computeBoundingSphere();
  if (conesLow.instanceColor) conesLow.instanceColor.needsUpdate = true;
  if (conesTop.instanceColor) conesTop.instanceColor.needsUpdate = true;
  group.add(trunks, conesLow, conesTop);
  disposables.push(trunkGeo, trunkMat, coneLowGeo, coneTopGeo, pineLeafMat);

  // 10. Distant Gunung Lawu Mountain Horizon Peaks (Cinematic Backdrop)
  const peakCount = 24;
  const peakGeo = new THREE.ConeGeometry(54, 76, 6);
  const peakMat = new THREE.MeshStandardMaterial({ color: 0x2d4a3e, roughness: 0.96, metalness: 0.0 });
  const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
  for (let i = 0; i < peakCount; i++) {
    const a = (i / peakCount) * Math.PI * 2;
    const dist = spec.radius + 95 + (i % 3) * 26;
    const hScale = 0.75 + (i % 4) * 0.28;
    dummy.position.set(Math.cos(a) * dist, 28 * hScale, Math.sin(a) * dist);
    dummy.rotation.set(0, a + i * 0.4, 0);
    dummy.scale.set(1.4 + (i % 3) * 0.3, hScale, 1.3);
    dummy.updateMatrix();
    peaks.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.39 + (i % 3) * 0.02, 0.28, 0.2 + (i % 4) * 0.03);
    peaks.setColorAt(i, tint);
  }
  peaks.computeBoundingSphere();
  if (peaks.instanceColor) peaks.instanceColor.needsUpdate = true;
  group.add(peaks);
  disposables.push(peakGeo, peakMat);

  // 11. Kabut Volumetrik Ringan (Drifting Soft-Gradient Mountain Mist Ribbons)
  const mistGeo = new THREE.PlaneGeometry(54, 34);
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(mistGeo, mistMat);

  const mistSeeds = [
    { x: -34, y: 1.8, z: 18, s: 1.3 },
    { x: 46, y: 2.2, z: 18, s: 1.2 },
    { x: -64, y: 2.4, z: 16, s: 1.15 },
    { x: -86, y: 8.8, z: -20, s: 1.05 },
    { x: 64, y: 11.2, z: -26, s: 1.1 },
    { x: -12, y: 12.6, z: -72, s: 1.25 },
    { x: 42, y: 13.8, z: -76, s: 1.15 },
    { x: 76, y: 7.4, z: 48, s: 1.1 },
    { x: -68, y: 6.2, z: 74, s: 1.2 },
    { x: 18, y: 8.6, z: -22, s: 0.95 },
    { x: -48, y: 13.4, z: -56, s: 1.0 },
    { x: 96, y: 14.5, z: -42, s: 1.25 },
  ];

  mistSeeds.forEach((ms, idx) => {
    const mesh = new THREE.Mesh(mistGeo, mistMat);
    mesh.position.set(ms.x, ms.y, ms.z);
    mesh.rotation.x = -Math.PI / 2 + 0.14;
    mesh.rotation.z = idx * 0.5;
    mesh.scale.setScalar(ms.s);
    group.add(mesh);
    mistLayers.push({
      mesh,
      baseX: ms.x,
      baseY: ms.y,
      baseZ: ms.z,
      speed: 0.25 + (idx % 4) * 0.08,
      phase: idx * 1.1,
    });
  });

  return { destructibleMeshes, animatedWaterTex: waterTex, mistLayers };
}

function buildLawuObstacle(
  obs: ArenaObstacle,
  groundY: number,
  mats: {
    cliffMat: THREE.Material;
    cliffMossMat: THREE.Material;
    woodWallMat: THREE.Material;
    roofMat: THREE.Material;
    teaMat: THREE.Material;
    stoneMat: THREE.Material;
    zincMat: THREE.Material;
    maxAnisotropy: number;
    disposables: Array<{ dispose: () => void }>;
  }
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, groundY, obs.z);
  g.rotation.y = obs.rotationY || 0;

  if (obs.kind === 'tebing') {
    // Layered faceted volcanic cliff formation + mossy crown
    const main = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55, 0),
      mats.cliffMat
    );
    main.scale.set(obs.width * 0.92, obs.height * 1.05, obs.depth * 0.92);
    main.position.y = obs.height * 0.42;
    main.castShadow = true;
    main.receiveShadow = true;
    g.add(main);

    const ledge = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.85, obs.height * 0.35, obs.depth * 0.82),
      mats.cliffMat
    );
    ledge.position.set(0.6, obs.height * 0.18, -0.5);
    ledge.castShadow = true;
    g.add(ledge);

    const mossCap = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 0),
      mats.cliffMossMat
    );
    mossCap.scale.set(obs.width * 0.78, 1.4, obs.depth * 0.76);
    mossCap.position.y = obs.height * 0.85;
    g.add(mossCap);
  } else if (obs.kind === 'perkebunan') {
    // Stepped highland tea/vegetable terrace + wooden farmer gubuk
    for (let t = 0; t < 3; t++) {
      const shrink = 1 - t * 0.18;
      const terraceWall = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width * shrink, 0.9, obs.depth * shrink),
        mats.stoneMat
      );
      terraceWall.position.y = 0.45 + t * 0.85;
      terraceWall.castShadow = true;
      terraceWall.receiveShadow = true;
      g.add(terraceWall);

      const foliage = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width * shrink - 0.5, 0.35, obs.depth * shrink - 0.5),
        mats.teaMat
      );
      foliage.position.y = 0.95 + t * 0.85;
      foliage.receiveShadow = true;
      g.add(foliage);
    }

    // Small wooden highland plantation shelter (gubuk)
    const hut = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.8), mats.woodWallMat);
    hut.position.set(obs.width * 0.2, 3.2, 0);
    hut.castShadow = true;
    g.add(hut);

    const hutRoof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.4, 4), mats.roofMat);
    hutRoof.rotation.y = Math.PI / 4;
    hutRoof.position.set(obs.width * 0.2, 4.9, 0);
    hutRoof.castShadow = true;
    g.add(hutRoof);
  } else if (obs.kind === 'pos_wisata') {
    // Tourist Overlook Pos Wisata Lawu (stone base + wood pillars + Joglo roof + signboard)
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, 0.5, obs.depth),
      mats.stoneMat
    );
    deck.position.y = 0.25;
    deck.receiveShadow = true;
    g.add(deck);

    for (const sx of [-obs.width * 0.38, obs.width * 0.38]) {
      for (const sz of [-obs.depth * 0.36, obs.depth * 0.36]) {
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.0, 8), mats.woodWallMat);
        pil.position.set(sx, 1.85, sz);
        pil.castShadow = true;
        g.add(pil);
      }
    }

    const lowRoof = new THREE.Mesh(
      new THREE.ConeGeometry(obs.width * 0.72, 1.8, 4),
      mats.roofMat
    );
    lowRoof.rotation.y = Math.PI / 4;
    lowRoof.position.y = 4.1;
    lowRoof.castShadow = true;
    g.add(lowRoof);

    const topRoof = new THREE.Mesh(
      new THREE.ConeGeometry(obs.width * 0.38, 1.5, 4),
      mats.roofMat
    );
    topRoof.rotation.y = Math.PI / 4;
    topRoof.position.y = 5.2;
    g.add(topRoof);

    if (obs.label) {
      const signTex = createIndonesianBillboardTexture(
        obs.label,
        'KAWASAN WISATA LAWU',
        '#064e3b',
        '#facc15',
        mats.maxAnisotropy
      );
      mats.disposables.push(signTex);
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width * 0.82, 1.15, 0.2),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
      );
      sign.position.set(0, 3.1, obs.depth * 0.44);
      g.add(sign);
    }
  } else if (obs.kind === 'batu_gunung') {
    const main = new THREE.Mesh(
      new THREE.DodecahedronGeometry(Math.max(obs.width, obs.depth) * 0.46, 0),
      mats.cliffMat
    );
    main.scale.set(1.05, obs.height / 6.2, 0.92);
    main.position.y = obs.height * 0.38;
    main.castShadow = true;
    main.receiveShadow = true;
    g.add(main);

    const side = new THREE.Mesh(
      new THREE.DodecahedronGeometry(Math.min(obs.width, obs.depth) * 0.32, 0),
      mats.stoneMat
    );
    side.position.set(obs.width * 0.25, obs.height * 0.25, -obs.depth * 0.2);
    side.castShadow = true;
    g.add(side);
  } else if (obs.kind === 'barrier') {
    // Bus Wisata Pariwisata parked at tourist parking area
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, obs.height * 0.72, obs.depth),
      new THREE.MeshStandardMaterial({ color: obs.color || '#0284c7', roughness: 0.4, metalness: 0.35 })
    );
    body.position.y = obs.height * 0.44;
    body.castShadow = true;
    g.add(body);

    const cabinWin = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.86, obs.height * 0.28, obs.depth + 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.7 })
    );
    cabinWin.position.y = obs.height * 0.62;
    g.add(cabinWin);

    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
    for (const wx of [-obs.width * 0.34, obs.width * 0.34]) {
      for (const wz of [-obs.depth * 0.46, obs.depth * 0.46]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12), wheelMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, 0.55, wz);
        g.add(w);
      }
    }
  } else if (obs.kind === 'destructible_fence') {
    // Timber mountain barricade across shortcuts
    for (const sx of [-obs.width * 0.38, 0, obs.width * 0.38]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, obs.height, 8), mats.woodWallMat);
      post.position.set(sx, obs.height * 0.5, 0);
      post.castShadow = true;
      g.add(post);
    }
    for (const ry of [0.65, 1.45]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 0.26, 0.22), mats.woodWallMat);
      rail.position.y = ry;
      rail.castShadow = true;
      g.add(rail);
    }
  } else if (obs.kind === 'destructible_crate') {
    // Stacked wooden supply crates
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.6, 1.5, obs.depth * 0.6), mats.woodWallMat);
    c1.position.set(-0.7, 0.75, 0.4);
    c1.castShadow = true;
    g.add(c1);

    const c2 = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.48, 1.35, obs.depth * 0.48), mats.woodWallMat);
    c2.position.set(0.95, 0.68, -0.5);
    c2.castShadow = true;
    g.add(c2);

    const cTop = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.42, 1.15, obs.depth * 0.42), mats.zincMat);
    cTop.position.set(-0.3, 2.05, 0.2);
    cTop.castShadow = true;
    g.add(cTop);
  }

  return g;
}
