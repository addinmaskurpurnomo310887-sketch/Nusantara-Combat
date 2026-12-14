import * as THREE from 'three';
import { ArenaObstacle, ArenaSpec } from '../../../types/game';
import {
  createAsphaltRoadTexture,
  createBambooWoodTexture,
  createCorrugatedTexture,
  createDirtRoadTexture,
  createGentengRoofTexture,
  createRicePaddyTexture,
  createRiverWaterTexture,
  createVillageSoilTexture,
} from '../materials';
import { buildCommonCoverObstacle, isCommonCoverKind } from './CoverObstacleBuilder';

export interface KampungBuildExtras {
  destructibleMeshes: Map<string, THREE.Group>;
  animatedWaterTex: THREE.Texture;
}

export function buildKampungNusantaraEnvironment(
  spec: ArenaSpec,
  group: THREE.Group,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): KampungBuildExtras {
  const destructibleMeshes = new Map<string, THREE.Group>();

  // 1. Procedural Indonesian Village Textures (SRGBColorSpace + maxAnisotropy)
  const soilTex = createVillageSoilTexture(maxAnisotropy, 34);
  const asphaltTexNS = createAsphaltRoadTexture(maxAnisotropy, 1, 18);
  const asphaltTexEW = createAsphaltRoadTexture(maxAnisotropy, 1, 18);
  const dirtTexLong = createDirtRoadTexture(maxAnisotropy, 1, 14);
  const dirtTexCross = createDirtRoadTexture(maxAnisotropy, 1, 10);
  const gentengTex = createGentengRoofTexture(maxAnisotropy);
  const paddyTex = createRicePaddyTexture(maxAnisotropy);
  const waterTex = createRiverWaterTexture(maxAnisotropy);
  const woodTex = createBambooWoodTexture('#8b5a2b', maxAnisotropy);
  const bambooTex = createBambooWoodTexture('#a38b47', maxAnisotropy);
  const zincTex = createCorrugatedTexture('#64748b', maxAnisotropy);

  disposables.push(
    soilTex,
    asphaltTexNS,
    asphaltTexEW,
    dirtTexLong,
    dirtTexCross,
    gentengTex,
    paddyTex,
    waterTex,
    woodTex,
    bambooTex,
    zincTex
  );

  // 2. Vast Tropical Village Ground (extends well beyond arena radius so there is zero void)
  const outerGroundGeo = new THREE.CircleGeometry(spec.radius * 3.1, 64);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    map: soilTex,
    roughness: 0.94,
    metalness: 0.02,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.receiveShadow = true;
  group.add(outerGround);
  disposables.push(outerGroundGeo, outerGroundMat);

  // Playable Perimeter Guide Ring (subtle golden-ochre kampung boundary markers)
  const ringGeo = new THREE.RingGeometry(spec.radius - 1.1, spec.radius + 1.1, 72);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    emissive: 0xca8a04,
    emissiveIntensity: 0.18,
    roughness: 0.65,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.03;
  group.add(ringMesh);
  disposables.push(ringGeo, ringMat);

  // 3. Distant Green Tropical Hills Ring (Horizon Depth)
  const hillCount = 26;
  const hillGeo = new THREE.ConeGeometry(42, 26, 7);
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x3f6212,
    roughness: 0.95,
    metalness: 0.0,
  });
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < hillCount; i++) {
    const a = (i / hillCount) * Math.PI * 2;
    const dist = spec.radius + 78 + (i % 3) * 18;
    const scaleH = 0.8 + (i % 4) * 0.25;
    dummy.position.set(Math.cos(a) * dist, 11 * scaleH, Math.sin(a) * dist);
    dummy.rotation.set(0, a + i * 0.3, 0);
    dummy.scale.set(1.5 + (i % 3) * 0.4, scaleH, 1.4);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.27 + (i % 3) * 0.02, 0.45, 0.24 + (i % 4) * 0.03);
    hills.setColorAt(i, tint);
  }
  hills.computeBoundingSphere();
  if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  group.add(hills);
  disposables.push(hillGeo, hillMat);

  // 4. Sungai (Tropical River along x = 50) & Riverbanks
  const riverX = spec.riverX ?? 50;
  const riverW = spec.riverWidth ?? 16;
  const riverBedGeo = new THREE.PlaneGeometry(riverW + 3, spec.radius * 2.2);
  const riverBedMat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    roughness: 0.95,
  });
  const riverBed = new THREE.Mesh(riverBedGeo, riverBedMat);
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(riverX, 0.02, 0);
  riverBed.receiveShadow = true;
  group.add(riverBed);

  const waterGeo = new THREE.PlaneGeometry(riverW, spec.radius * 2.2);
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    roughness: 0.16,
    metalness: 0.38,
    transparent: true,
    opacity: 0.9,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(riverX, 0.05, 0);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  disposables.push(riverBedGeo, riverBedMat, waterGeo, waterMat);

  // Riverbank boulders (InstancedMesh, kept clear of bridges at z = -18 & z = 48)
  const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 });
  const bankRocks: Array<{ x: number; z: number; s: number }> = [];
  for (let z = -126; z <= 126; z += 10) {
    if (Math.abs(z + 18) < 12 || Math.abs(z - 48) < 11) continue;
    bankRocks.push({ x: riverX - riverW * 0.5 - 0.6, z: z + ((z * 3) % 3), s: 0.75 + (Math.abs(z) % 4) * 0.18 });
    bankRocks.push({ x: riverX + riverW * 0.5 + 0.6, z: z + 4, s: 0.75 + (Math.abs(z + 2) % 4) * 0.18 });
  }
  const bankRockInst = new THREE.InstancedMesh(rockGeo, rockMat, bankRocks.length);
  bankRocks.forEach((r, idx) => {
    dummy.position.set(r.x, 0.32 * r.s, r.z);
    dummy.rotation.set(idx * 0.4, idx * 0.7, idx * 0.2);
    dummy.scale.set(r.s * 1.2, r.s * 0.7, r.s);
    dummy.updateMatrix();
    bankRockInst.setMatrixAt(idx, dummy.matrix);
  });
  bankRockInst.computeBoundingSphere();
  group.add(bankRockInst);
  disposables.push(rockGeo, rockMat);

  // 5. Jalan Aspal Utama & Jalan Kampung (Layered >= 0.04 on Y to avoid Z-fighting)
  const roadMatNS = new THREE.MeshStandardMaterial({
    map: asphaltTexNS,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 252), roadMatNS);
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.set(0, 0.06, 0);
  roadNS.receiveShadow = true;
  group.add(roadNS);

  const roadMatEW = new THREE.MeshStandardMaterial({
    map: asphaltTexEW,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  // West asphalt stretch & East asphalt stretch (split at river so it doesn't cover river water)
  const roadEWWest = new THREE.Mesh(new THREE.PlaneGeometry(162, 13), roadMatEW);
  roadEWWest.rotation.x = -Math.PI / 2;
  roadEWWest.rotation.z = Math.PI / 2;
  roadEWWest.position.set(-41, 0.065, -18);
  roadEWWest.receiveShadow = true;
  group.add(roadEWWest);

  const roadEWEast = new THREE.Mesh(new THREE.PlaneGeometry(72, 13), roadMatEW);
  roadEWEast.rotation.x = -Math.PI / 2;
  roadEWEast.rotation.z = Math.PI / 2;
  roadEWEast.position.set(95, 0.065, -18);
  roadEWEast.receiveShadow = true;
  group.add(roadEWEast);

  // Crossroads junction patch (smooth dark asphalt square at 0, -18)
  const juncGeo = new THREE.PlaneGeometry(15, 14);
  const juncMat = new THREE.MeshStandardMaterial({ color: 0x333842, roughness: 0.86 });
  const juncMesh = new THREE.Mesh(juncGeo, juncMat);
  juncMesh.rotation.x = -Math.PI / 2;
  juncMesh.position.set(0, 0.072, -18);
  juncMesh.receiveShadow = true;
  group.add(juncMesh);
  disposables.push(roadMatNS, roadMatEW, juncGeo, juncMat);

  // Jalan Kampung (Compacted Dirt Alternative Routes)
  const dirtMatLong = new THREE.MeshStandardMaterial({ map: dirtTexLong, roughness: 0.94 });
  const dirtMatCross = new THREE.MeshStandardMaterial({ map: dirtTexCross, roughness: 0.94 });
  disposables.push(dirtMatLong, dirtMatCross);

  const addDirtTrack = (x: number, z: number, width: number, length: number, rotZ = 0) => {
    const geo = new THREE.PlaneGeometry(width, length);
    const mesh = new THREE.Mesh(geo, rotZ === 0 ? dirtMatLong : dirtMatCross);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotZ;
    mesh.position.set(x, 0.055, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
  };

  // West village alley & Gudang lane
  addDirtTrack(-56, -24, 9.5, 164, 0);
  // Gang sempit lane between houses
  addDirtTrack(-35, -60, 9.5, 58, 0);
  // East paddy flank track
  addDirtTrack(84, 0, 9.5, 200, 0);
  // South kampung lane (west of river + east of river)
  addDirtTrack(-26, 48, 126, 9.5, Math.PI / 2);
  addDirtTrack(84, 48, 52, 9.5, Math.PI / 2);
  // North kampung shortcut behind houses
  addDirtTrack(-36, -86, 98, 9.0, Math.PI / 2);

  // 6. Jembatan Kecil (2 Small Indonesian Wooden & Concrete Bridges spanning Sungai)
  const bridgeWoodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82 });
  const bridgePierMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 });
  const bridgeRailMat = new THREE.MeshStandardMaterial({ map: bambooTex, roughness: 0.78 });
  disposables.push(bridgeWoodMat, bridgePierMat, bridgeRailMat);

  for (const b of spec.bridges || []) {
    const brgGrp = new THREE.Group();
    brgGrp.position.set(b.x, 0, b.z);

    // Timber bridge deck
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(b.length, 0.38, b.width),
      bridgeWoodMat
    );
    deck.position.y = b.deckHeight - 0.19;
    deck.castShadow = true;
    deck.receiveShadow = true;
    brgGrp.add(deck);

    // Stone piers on both banks & mid-stream
    for (const px of [-b.length * 0.45, 0, b.length * 0.45]) {
      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, b.deckHeight + 0.2, b.width - 0.4),
        bridgePierMat
      );
      pier.position.set(px, (b.deckHeight - 0.2) * 0.5, 0);
      pier.castShadow = true;
      brgGrp.add(pier);
    }

    // Bamboo/timber side guardrails & posts
    for (const sz of [-b.width * 0.47, b.width * 0.47]) {
      const railTop = new THREE.Mesh(
        new THREE.BoxGeometry(b.length + 0.4, 0.18, 0.22),
        bridgeRailMat
      );
      railTop.position.set(0, b.deckHeight + 0.78, sz);
      railTop.castShadow = true;
      brgGrp.add(railTop);

      for (let px = -b.length * 0.44; px <= b.length * 0.44; px += 3.5) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.16, 0.9, 6),
          bridgeRailMat
        );
        post.position.set(px, b.deckHeight + 0.45, sz);
        post.castShadow = true;
        brgGrp.add(post);
      }
    }

    group.add(brgGrp);
  }

  // 7. Persawahan (Indonesian Terraced Rice Paddies with Raised Earth Bunds)
  const paddyMat = new THREE.MeshStandardMaterial({
    map: paddyTex,
    roughness: 0.42,
    metalness: 0.18,
  });
  const bundMat = new THREE.MeshStandardMaterial({ color: 0x6b5638, roughness: 0.95 });
  disposables.push(paddyMat, bundMat);

  const addRicePaddyBlock = (x: number, z: number, w: number, d: number, plotsX: number, plotsZ: number) => {
    const padGrp = new THREE.Group();
    padGrp.position.set(x, 0, z);

    const field = new THREE.Mesh(new THREE.PlaneGeometry(w, d), paddyMat);
    field.rotation.x = -Math.PI / 2;
    field.position.y = 0.05;
    field.receiveShadow = true;
    padGrp.add(field);

    // Low drivable earthen pematang sawah bunds
    for (let ix = 0; ix <= plotsX; ix++) {
      const bx = -w * 0.5 + (ix / plotsX) * w;
      const bund = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, d + 0.5), bundMat);
      bund.position.set(bx, 0.12, 0);
      bund.receiveShadow = true;
      padGrp.add(bund);
    }
    for (let iz = 0; iz <= plotsZ; iz++) {
      const bz = -d * 0.5 + (iz / plotsZ) * d;
      const bund = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.24, 0.65), bundMat);
      bund.position.set(0, 0.12, bz);
      bund.receiveShadow = true;
      padGrp.add(bund);
    }
    group.add(padGrp);
  };

  // Northeast Paddies
  addRicePaddyBlock(98, -68, 34, 62, 2, 3);
  // Northwest Paddies
  addRicePaddyBlock(-94, -84, 34, 30, 2, 2);
  // Southeast Paddies
  addRicePaddyBlock(98, 22, 32, 34, 2, 2);
  addRicePaddyBlock(92, 82, 42, 42, 2, 2);

  // 8. Area Lapangan Desa (Open Village Field at x = -28, z = 20)
  const fieldGrp = new THREE.Group();
  fieldGrp.position.set(-28, 0, 20);

  const turfMat = new THREE.MeshStandardMaterial({ color: 0x4d7c2b, roughness: 0.92 });
  const chalkMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
  const turfMesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 38), turfMat);
  turfMesh.rotation.x = -Math.PI / 2;
  turfMesh.position.y = 0.045;
  turfMesh.receiveShadow = true;
  fieldGrp.add(turfMesh);

  // Pitch boundary & center circle chalk lines
  const lineTop = new THREE.Mesh(new THREE.PlaneGeometry(36, 0.35), chalkMat);
  lineTop.rotation.x = -Math.PI / 2;
  lineTop.position.set(0, 0.055, -17);
  const lineBot = lineTop.clone();
  lineBot.position.z = 17;
  const lineMid = lineTop.clone();
  lineMid.position.z = 0;
  const centerCircle = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.0, 28), chalkMat);
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.y = 0.056;
  fieldGrp.add(lineTop, lineBot, lineMid, centerCircle);

  // Two small wooden goalposts (visual landmarks at north/south ends of Lapangan Desa)
  const goalMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 });
  for (const gz of [-17.5, 17.5]) {
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.5, 6), goalMat);
    postL.position.set(-3.2, 1.25, gz);
    const postR = postL.clone();
    postR.position.x = 3.2;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6.6, 6), goalMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 2.5, gz);
    fieldGrp.add(postL, postR, bar);
  }

  // Indonesian Bendera Merah Putih Flagpole at the edge of Lapangan Desa
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.15, 9.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.7 })
  );
  pole.position.set(-20.5, 4.75, -15);
  pole.castShadow = true;
  const flagRed = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.85, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 })
  );
  flagRed.position.set(-19.1, 8.95, -15);
  const flagWhite = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.85, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 })
  );
  flagWhite.position.set(-19.1, 8.1, -15);
  fieldGrp.add(pole, flagRed, flagWhite);

  group.add(fieldGrp);
  disposables.push(turfMat, chalkMat, goalMat);

  // 9. Multi-Part Indonesian Village Structures & Destructible Obstacles
  const sharedMats = {
    gentengMat: new THREE.MeshStandardMaterial({ map: gentengTex, roughness: 0.72 }),
    woodMat: bridgeWoodMat,
    bambooMat: bridgeRailMat,
    zincMat: new THREE.MeshStandardMaterial({ map: zincTex, roughness: 0.5, metalness: 0.5 }),
    plinthMat: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }),
    darkTimberMat: new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.82 }),
    glassMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.6 }),
    hayMat: new THREE.MeshStandardMaterial({ color: 0xd4a74a, roughness: 0.94 }),
    sackMat: new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 0.9 }),
  };
  disposables.push(
    sharedMats.gentengMat,
    sharedMats.zincMat,
    sharedMats.plinthMat,
    sharedMats.darkTimberMat,
    sharedMats.glassMat,
    sharedMats.hayMat,
    sharedMats.sackMat
  );

  for (const obs of spec.obstacles) {
    const obsGrp = isCommonCoverKind(obs.kind)
      ? buildCommonCoverObstacle(obs, 0, maxAnisotropy, disposables)
      : buildKampungObstacleMesh(obs, sharedMats, disposables);
    group.add(obsGrp);
    if (obs.destructible) {
      destructibleMeshes.set(obs.id, obsGrp);
    }
  }

  // 10. Tropical Vegetation: Pohon Kelapa (Coconut Palms) & Rumpun Pisang/Semak (InstancedMesh)
  buildTropicalVegetation(spec, group, disposables);

  return { destructibleMeshes, animatedWaterTex: waterTex };
}

function buildKampungObstacleMesh(
  obs: ArenaObstacle,
  mats: {
    gentengMat: THREE.MeshStandardMaterial;
    woodMat: THREE.MeshStandardMaterial;
    bambooMat: THREE.MeshStandardMaterial;
    zincMat: THREE.MeshStandardMaterial;
    plinthMat: THREE.MeshStandardMaterial;
    darkTimberMat: THREE.MeshStandardMaterial;
    glassMat: THREE.MeshStandardMaterial;
    hayMat: THREE.MeshStandardMaterial;
    sackMat: THREE.MeshStandardMaterial;
  },
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, 0, obs.z);
  g.rotation.y = obs.rotationY || 0;

  if (obs.kind === 'rumah_kampung') {
    const wallMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#f5efe6',
      roughness: 0.88,
    });
    disposables.push(wallMat);

    // Stone foundation plinth
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.5, 0.55, obs.depth + 0.5),
      mats.plinthMat
    );
    plinth.position.y = 0.275;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Main plaster house body
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.92, 3.2, obs.depth * 0.78),
      wallMat
    );
    body.position.set(0, 2.15, -obs.depth * 0.08);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Wooden front door & 2 shuttered windows facing +Z
    const frontZ = obs.depth * 0.315;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.2), mats.darkTimberMat);
    door.position.set(0, 1.7, frontZ);
    g.add(door);

    for (const wx of [-obs.width * 0.26, obs.width * 0.26]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.35, 0.22), mats.glassMat);
      win.position.set(wx, 2.2, frontZ);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.55, 0.14), mats.darkTimberMat);
      frame.position.set(wx, 2.2, frontZ - 0.03);
      g.add(frame, win);
    }

    // Front Teras overhang & pillars
    const terasZ = obs.depth * 0.43;
    for (const px of [-obs.width * 0.38, obs.width * 0.38]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.1, 8), mats.darkTimberMat);
      pillar.position.set(px, 2.05, terasZ);
      pillar.castShadow = true;
      g.add(pillar);
    }

    // Terracotta Genteng pitched pyramidal roof + ridge cap
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(obs.width, obs.depth) * 0.72, 2.75, 4),
      mats.gentengMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.06, 1, 0.88);
    roof.position.y = 5.05;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.45, 0.28, 0.4),
      mats.darkTimberMat
    );
    ridge.position.y = 6.32;
    g.add(ridge);
  } else if (obs.kind === 'warung') {
    const awningMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#0284c7',
      roughness: 0.65,
    });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.88 });
    disposables.push(awningMat, wallMat);

    // Timber base deck
    const base = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 0.35, obs.depth), mats.plinthMat);
    base.position.y = 0.175;
    g.add(base);

    // Back kiosk body
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.88, 2.7, obs.depth * 0.55),
      wallMat
    );
    body.position.set(0, 1.7, -obs.depth * 0.18);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Front wooden service counter + bench
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.82, 1.05, 0.75),
      mats.woodMat
    );
    counter.position.set(0, 0.88, obs.depth * 0.22);
    counter.castShadow = true;
    g.add(counter);

    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.68, 0.45, 0.55),
      mats.bambooMat
    );
    bench.position.set(0, 0.42, obs.depth * 0.42);
    g.add(bench);

    // Colorful snack jars (toples) on counter
    const jarColors = [0xef4444, 0xfacc15, 0x22c55e];
    jarColors.forEach((col, i) => {
      const jarMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.3 });
      disposables.push(jarMat);
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.45, 8), jarMat);
      jar.position.set(-1.4 + i * 1.4, 1.62, obs.depth * 0.22);
      g.add(jar);
    });

    // Tarp awning overhang + front bamboo poles
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width + 0.6, 0.2, obs.depth * 0.95),
      awningMat
    );
    awning.position.set(0, 3.25, 0.2);
    awning.rotation.x = 0.14;
    awning.castShadow = true;
    g.add(awning);

    for (const px of [-obs.width * 0.42, obs.width * 0.42]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.0, 6), mats.bambooMat);
      pole.position.set(px, 1.65, obs.depth * 0.42);
      g.add(pole);
    }
  } else if (obs.kind === 'pos_ronda') {
    // Raised timber platform
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, 0.7, obs.depth),
      mats.woodMat
    );
    deck.position.y = 0.35;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    // 4 Corner bamboo/wood posts
    const px = obs.width * 0.4;
    const pz = obs.depth * 0.4;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 3.0, 7), mats.darkTimberMat);
        post.position.set(sx * px, 2.15, sz * pz);
        post.castShadow = true;
        g.add(post);
      }
    }

    // Half-height wooden railings
    const railBack = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.82, 0.9, 0.22), mats.bambooMat);
    railBack.position.set(0, 1.15, -pz);
    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, obs.depth * 0.82), mats.bambooMat);
    railLeft.position.set(-px, 1.15, 0);
    g.add(railBack, railLeft);

    // Hanging Kentongan bamboo drum
    const kentongan = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.05, 8), mats.bambooMat);
    kentongan.position.set(px * 0.85, 2.55, pz * 0.72);
    g.add(kentongan);

    // Pitched genteng roof
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(obs.width * 0.85, 2.15, 4),
      mats.gentengMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 4.45;
    roof.castShadow = true;
    g.add(roof);
  } else if (obs.kind === 'gudang') {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.9 });
    disposables.push(wallMat);

    // Concrete foundation
    const base = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.6, 0.6, obs.depth + 0.6), mats.plinthMat);
    base.position.y = 0.3;
    g.add(base);

    // Main warehouse body
    const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 4.4, obs.depth), wallMat);
    body.position.y = 2.8;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Wide wooden agricultural barn doors
    const doors = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.4, 0.26), mats.darkTimberMat);
    doors.position.set(0, 2.3, obs.depth * 0.5 + 0.04);
    g.add(doors);

    // Corrugated zinc gable-like roof (2 pitched slabs)
    for (const sz of [-1, 1]) {
      const slope = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width + 1.2, 0.25, obs.depth * 0.64),
        mats.zincMat
      );
      slope.position.set(0, 5.75, sz * obs.depth * 0.26);
      slope.rotation.x = sz * 0.36;
      slope.castShadow = true;
      slope.receiveShadow = true;
      g.add(slope);
    }

    // Stacked rice sacks beside the gudang wall
    for (let i = 0; i < 3; i++) {
      const sack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.0), mats.sackMat);
      sack.position.set(-obs.width * 0.36 + (i % 2) * 0.4, 0.9 + Math.floor(i / 2) * 0.62, obs.depth * 0.5 + 0.65);
      sack.castShadow = true;
      g.add(sack);
    }
  } else if (obs.kind === 'destructible_fence') {
    // Bamboo/wood barrier with posts, rails, and red warning stripe
    const count = Math.max(3, Math.round(Math.max(obs.width, obs.depth) / 2.2));
    const alongX = obs.width >= obs.depth;
    const span = alongX ? obs.width : obs.depth;

    for (let i = 0; i < count; i++) {
      const offset = -span * 0.44 + (i / (count - 1)) * span * 0.88;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, obs.height, 7), mats.darkTimberMat);
      post.position.set(alongX ? offset : 0, obs.height * 0.5, alongX ? 0 : offset);
      post.castShadow = true;
      g.add(post);
    }
    for (const ry of [0.75, 1.55]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? obs.width : 0.28, 0.22, alongX ? 0.28 : obs.depth),
        mats.bambooMat
      );
      rail.position.y = ry;
      rail.castShadow = true;
      g.add(rail);
    }
    const warnMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });
    disposables.push(warnMat);
    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? 1.4 : 0.36, 0.5, alongX ? 0.36 : 1.4),
      warnMat
    );
    cloth.position.y = 1.65;
    g.add(cloth);
  } else if (obs.kind === 'destructible_crate') {
    // Stacked wooden supply crates
    const positions = [
      { x: -0.95, y: 0.85, z: -0.6, s: 1.7, ry: 0.1 },
      { x: 0.95, y: 0.85, z: 0.55, s: 1.7, ry: -0.15 },
      { x: 0.0, y: 2.35, z: 0.0, s: 1.45, ry: 0.25 },
    ];
    for (const p of positions) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(p.s, p.s, p.s), mats.woodMat);
      crate.position.set(p.x, p.y, p.z);
      crate.rotation.y = p.ry;
      crate.castShadow = true;
      crate.receiveShadow = true;
      g.add(crate);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(p.s + 0.08, 0.2, p.s + 0.08),
        mats.darkTimberMat
      );
      trim.position.set(p.x, p.y, p.z);
      trim.rotation.y = p.ry;
      g.add(trim);
    }
  } else if (obs.kind === 'destructible_hay') {
    // Stacked rice straw bales & grain sacks
    const hayCoords = [
      { x: -1.1, y: 0.65, z: -0.5, rx: 0, ry: 0.1 },
      { x: 1.1, y: 0.65, z: 0.4, rx: 0, ry: -0.2 },
      { x: -0.2, y: 0.65, z: 0.9, rx: 0, ry: 0.3 },
      { x: 0.0, y: 1.85, z: 0.0, rx: 0, ry: 0.15 },
    ];
    for (let i = 0; i < hayCoords.length; i++) {
      const c = hayCoords[i];
      const bale = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.92, 1.35, 10),
        i % 2 === 0 ? mats.hayMat : mats.sackMat
      );
      bale.rotation.z = Math.PI / 2;
      bale.rotation.y = c.ry;
      bale.position.set(c.x, c.y, c.z);
      bale.castShadow = true;
      bale.receiveShadow = true;
      g.add(bale);
    }
  }

  return g;
}

function buildTropicalVegetation(
  spec: ArenaSpec,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): void {
  // Hand-curated palm placements along riverbanks, rice paddies, houses, and perimeter (clear of roads & spawns)
  const palmSpots: Array<{ x: number; z: number; scale: number; lean: number }> = [
    // Along riverbanks (avoiding bridges at z=-18, z=48)
    { x: 37, z: -48, scale: 1.1, lean: 0.16 },
    { x: 37, z: 12, scale: 1.0, lean: -0.14 },
    { x: 37, z: 80, scale: 1.15, lean: 0.15 },
    { x: 63, z: -50, scale: 1.05, lean: -0.17 },
    { x: 63, z: 12, scale: 1.12, lean: 0.14 },
    { x: 63, z: 76, scale: 1.0, lean: -0.15 },
    // Around houses & village edges
    { x: -12, z: -62, scale: 1.0, lean: 0.12 },
    { x: -62, z: -72, scale: 1.15, lean: -0.14 },
    { x: -94, z: -42, scale: 1.08, lean: 0.15 },
    { x: -64, z: 6, scale: 0.95, lean: -0.12 },
    { x: -92, z: 60, scale: 1.1, lean: 0.16 },
    { x: -34, z: 76, scale: 1.05, lean: -0.13 },
    { x: 26, z: -90, scale: 1.12, lean: 0.14 },
    { x: 112, z: -46, scale: 1.18, lean: -0.16 },
    { x: 114, z: 36, scale: 1.08, lean: 0.13 },
    { x: 110, z: 92, scale: 1.15, lean: -0.15 },
  ];

  // Outer perimeter ring of coconut palms (natural green border)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + 0.08;
    const r = spec.radius + 7 + (i % 3) * 4.5;
    palmSpots.push({
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      scale: 0.95 + (i % 4) * 0.14,
      lean: (i % 2 === 0 ? 1 : -1) * 0.14,
    });
  }

  const dummy = new THREE.Object3D();

  // Instanced curved multi-segment palm trunks (3 segments per palm)
  const trunkSegGeo = new THREE.CylinderGeometry(0.24, 0.34, 3.1, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x785233, roughness: 0.94 });
  const frondGeo = new THREE.ConeGeometry(0.95, 4.4, 4);
  frondGeo.translate(0, 2.1, 0);
  frondGeo.rotateX(Math.PI * 0.56);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.78 });
  const nutGeo = new THREE.SphereGeometry(0.26, 6, 6);
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x654321, roughness: 0.85 });

  const totalSegs = palmSpots.length * 3;
  const frondsPerPalm = 7;
  const totalFronds = palmSpots.length * frondsPerPalm;
  const totalNuts = palmSpots.length * 3;

  const trunkInst = new THREE.InstancedMesh(trunkSegGeo, trunkMat, totalSegs);
  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, totalFronds);
  const nutInst = new THREE.InstancedMesh(nutGeo, nutMat, totalNuts);
  trunkInst.castShadow = true;
  frondInst.castShadow = true;

  const tint = new THREE.Color();
  let segIdx = 0;
  let frondIdx = 0;
  let nutIdx = 0;

  palmSpots.forEach((p, i) => {
    const yaw = i * 1.15;
    const segH = 2.9 * p.scale;
    // Compute crown top along gently curved trunk
    let cx = p.x;
    let cy = 0;
    let cz = p.z;
    for (let s = 0; s < 3; s++) {
      const tilt = p.lean * (s + 0.6);
      const dx = Math.sin(yaw) * Math.sin(tilt) * segH;
      const dz = Math.cos(yaw) * Math.sin(tilt) * segH;
      const dy = Math.cos(tilt) * segH;

      dummy.position.set(cx + dx * 0.5, cy + dy * 0.5, cz + dz * 0.5);
      dummy.rotation.set(tilt * Math.cos(yaw), yaw, -tilt * Math.sin(yaw));
      const taper = 1 - s * 0.14;
      dummy.scale.set(p.scale * taper, p.scale, p.scale * taper);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(segIdx++, dummy.matrix);

      cx += dx;
      cy += dy;
      cz += dz;
    }

    // Radiating arched palm fronds
    for (let f = 0; f < frondsPerPalm; f++) {
      const fa = (f / frondsPerPalm) * Math.PI * 2 + yaw;
      dummy.position.set(cx, cy - 0.15, cz);
      dummy.rotation.set(0.24 + (f % 2) * 0.15, fa, 0);
      const fs = p.scale * (0.9 + (f % 3) * 0.12);
      dummy.scale.set(fs * 0.85, fs * 0.45, fs);
      dummy.updateMatrix();
      frondInst.setMatrixAt(frondIdx, dummy.matrix);
      tint.setHSL(0.32 + (f % 3) * 0.025, 0.62, 0.34 + (i % 3) * 0.04);
      frondInst.setColorAt(frondIdx, tint);
      frondIdx++;
    }

    // 3 coconuts clustered below crown
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2 + yaw;
      dummy.position.set(
        cx + Math.cos(ca) * 0.38 * p.scale,
        cy - 0.42 * p.scale,
        cz + Math.sin(ca) * 0.38 * p.scale
      );
      dummy.rotation.set(0, ca, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      nutInst.setMatrixAt(nutIdx++, dummy.matrix);
    }
  });

  trunkInst.computeBoundingSphere();
  frondInst.computeBoundingSphere();
  nutInst.computeBoundingSphere();
  if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, frondInst, nutInst);

  // Tropical banana/shrub foliage clusters around village perimeter & houses
  const bushGeo = new THREE.DodecahedronGeometry(1.45, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.88 });
  const bushCount = 44;
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
  for (let i = 0; i < bushCount; i++) {
    const a = (i / bushCount) * Math.PI * 2;
    const r = spec.radius + 3.5 + (i % 4) * 2.5;
    const s = 0.85 + (i % 3) * 0.3;
    dummy.position.set(Math.cos(a) * r, 0.9 * s, Math.sin(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(s * 1.25, s * 0.85, s * 1.15);
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.34 + (i % 3) * 0.03, 0.58, 0.28 + (i % 4) * 0.04);
    bushes.setColorAt(i, tint);
  }
  bushes.computeBoundingSphere();
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  group.add(bushes);

  disposables.push(trunkSegGeo, trunkMat, frondGeo, frondMat, nutGeo, nutMat, bushGeo, bushMat);
}
