import * as THREE from 'three';
import { ArenaId } from '../../../types/game';
import { ARENAS } from '../../../data/arenas';
import {
  createAsphaltRoadTexture,
  createBambooWoodTexture,
  createCorrugatedTexture,
  createGroundTexture,
  createHazardStripeTexture,
} from '../materials';

import { AnimatedPickupRig, createPickupRig } from '../weapons/PickupMeshBuilder';
import { buildKampungNusantaraEnvironment } from './KampungNusantaraBuilder';
import { buildKotaMetropolitanEnvironment } from './KotaMetropolitanBuilder';
import { buildPegununganLawuEnvironment, LawuMistLayer } from './PegununganLawuBuilder';
import { buildPelabuhanNusantaraEnvironment } from './PelabuhanNusantaraBuilder';
import { buildPanturaRacingWarEnvironment } from './PanturaRacingWarBuilder';
import { buildCommonCoverObstacle, isCommonCoverKind } from './CoverObstacleBuilder';
import { getArenaTerrainHeight } from '../../../data/mountainTerrain';

export interface ArenaBuildResult {
  group: THREE.Group;
  barrelMeshes: Map<string, THREE.Group>;
  destructibleMeshes: Map<string, THREE.Group>;
  pickupMeshes: Map<string, THREE.Group>;
  pickupRigs: Map<string, AnimatedPickupRig>;
  animatedWaterTex?: THREE.Texture;
  mistLayers?: LawuMistLayer[];
  disposables: Array<{ dispose: () => void }>;
}

export function buildArenaScene(
  arenaId: ArenaId,
  scene: THREE.Scene,
  maxAnisotropy: number
): ArenaBuildResult {
  const spec = ARENAS[arenaId];
  const group = new THREE.Group();
  const barrelMeshes = new Map<string, THREE.Group>();
  let destructibleMeshes = new Map<string, THREE.Group>();
  const pickupMeshes = new Map<string, THREE.Group>();
  const pickupRigs = new Map<string, AnimatedPickupRig>();
  let animatedWaterTex: THREE.Texture | undefined;
  let mistLayers: LawuMistLayer[] | undefined;
  const disposables: Array<{ dispose: () => void }> = [];

  scene.background = new THREE.Color(spec.skyColor);
  scene.fog = new THREE.FogExp2(
    spec.fogColor,
    arenaId === 'pantura_racing_war'
      ? 0.0028
      : arenaId === 'pegunungan_lawu'
      ? 0.0044
      : arenaId === 'pelabuhan_nusantara'
      ? 0.0034
      : arenaId === 'kampung_nusantara' || arenaId === 'kota_metropolitan'
      ? 0.0032
      : 0.0052
  );

  const hazardTex = createHazardStripeTexture(maxAnisotropy);
  const bridgeRampTex = createBambooWoodTexture('#7c5330', maxAnisotropy);
  const asphaltRampTex = createAsphaltRoadTexture(maxAnisotropy, 1, 4);
  disposables.push(hazardTex, bridgeRampTex, asphaltRampTex);

  if (arenaId === 'kampung_nusantara') {
    const knExtras = buildKampungNusantaraEnvironment(
      spec,
      group,
      maxAnisotropy,
      disposables
    );
    destructibleMeshes = knExtras.destructibleMeshes;
    animatedWaterTex = knExtras.animatedWaterTex;
  } else if (arenaId === 'kota_metropolitan') {
    const kmExtras = buildKotaMetropolitanEnvironment(
      spec,
      group,
      maxAnisotropy,
      disposables
    );
    destructibleMeshes = kmExtras.destructibleMeshes;
  } else if (arenaId === 'pegunungan_lawu') {
    const lwExtras = buildPegununganLawuEnvironment(
      spec,
      group,
      maxAnisotropy,
      disposables
    );
    destructibleMeshes = lwExtras.destructibleMeshes;
    animatedWaterTex = lwExtras.animatedWaterTex;
    mistLayers = lwExtras.mistLayers;
  } else if (arenaId === 'pelabuhan_nusantara') {
    const pnExtras = buildPelabuhanNusantaraEnvironment(
      spec,
      group,
      maxAnisotropy,
      disposables
    );
    destructibleMeshes = pnExtras.destructibleMeshes;
    animatedWaterTex = pnExtras.animatedWaterTex;
  } else if (arenaId === 'pantura_racing_war') {
    const ptExtras = buildPanturaRacingWarEnvironment(
      spec,
      group,
      maxAnisotropy,
      disposables
    );
    destructibleMeshes = ptExtras.destructibleMeshes;
    animatedWaterTex = ptExtras.animatedWaterTex;
  } else {
    // Extended terrain beyond playable perimeter (no floating square void!)
    const groundTex = createGroundTexture(
      spec.groundColor,
      arenaId === 'kampung_merapi' ? '#1c1917' : '#0f172a',
      spec.accentColor,
      maxAnisotropy,
      36
    );
    disposables.push(groundTex);

    const outerGround = new THREE.Mesh(
      new THREE.CircleGeometry(spec.radius * 2.7, 64),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: 0.9,
        metalness: 0.05,
      })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.receiveShadow = true;
    group.add(outerGround);

    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(spec.radius - 1.2, spec.radius + 1.2, 64),
      new THREE.MeshStandardMaterial({
        color: spec.accentColor,
        emissive: spec.accentColor,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.03;
    group.add(ringMesh);

    // Natural perimeter ring (cliffs / trees / seawall bollards using InstancedMesh)
    const perimeterCount = 48;
    if (arenaId === 'kampung_merapi') {
      const rockGeo = new THREE.DodecahedronGeometry(6.5, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x292524,
        roughness: 0.92,
        metalness: 0.05,
      });
      const inst = new THREE.InstancedMesh(rockGeo, rockMat, perimeterCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < perimeterCount; i++) {
        const a = (i / perimeterCount) * Math.PI * 2;
        const r = spec.radius + 7 + (i % 3) * 3;
        dummy.position.set(Math.cos(a) * r, 3.2, Math.sin(a) * r);
        dummy.rotation.set(i * 0.4, a, i * 0.2);
        const s = 0.85 + (i % 5) * 0.14;
        dummy.scale.set(s * 1.4, s * 1.6, s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.computeBoundingSphere();
      group.add(inst);
      disposables.push(rockGeo, rockMat);
    } else if (arenaId === 'alun_alun') {
      const trunkGeo = new THREE.CylinderGeometry(0.7, 1.0, 5.5, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.95 });
      const crownGeo = new THREE.DodecahedronGeometry(4.2, 1);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, perimeterCount);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, perimeterCount);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();

      for (let i = 0; i < perimeterCount; i++) {
        const a = (i / perimeterCount) * Math.PI * 2;
        const r = spec.radius + 7.5 + (i % 3) * 4;
        const s = 0.85 + (i % 4) * 0.15;
        dummy.position.set(Math.cos(a) * r, 2.75 * s, Math.sin(a) * r);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(Math.cos(a) * r, 6.8 * s, Math.sin(a) * r);
        dummy.scale.set(s * 1.15, s * 0.95, s * 1.15);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
        color.setHSL(0.36 + (i % 3) * 0.02, 0.55, 0.25 + (i % 4) * 0.03);
        crowns.setColorAt(i, color);
      }
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      group.add(trunks, crowns);
      disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);
    } else {
      const sea = new THREE.Mesh(
        new THREE.RingGeometry(spec.radius + 6, spec.radius * 3.1, 64),
        new THREE.MeshStandardMaterial({
          color: 0x0c4a6e,
          roughness: 0.18,
          metalness: 0.65,
        })
      );
      sea.rotation.x = -Math.PI / 2;
      sea.position.y = -0.35;
      group.add(sea);

      const bollardGeo = new THREE.CylinderGeometry(1.4, 1.7, 3.2, 10);
      const bollardMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.55,
        metalness: 0.6,
      });
      const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, perimeterCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < perimeterCount; i++) {
        const a = (i / perimeterCount) * Math.PI * 2;
        const r = spec.radius + 2.6;
        dummy.position.set(Math.cos(a) * r, 1.6, Math.sin(a) * r);
        dummy.updateMatrix();
        bollards.setMatrixAt(i, dummy.matrix);
      }
      bollards.computeBoundingSphere();
      group.add(bollards);
      disposables.push(bollardGeo, bollardMat);
    }

    // Standard Arena Obstacles (Cover & Hiding Spots)
    for (const obs of spec.obstacles) {
      if (isCommonCoverKind(obs.kind)) {
        group.add(buildCommonCoverObstacle(obs, 0, maxAnisotropy, disposables));
        continue;
      }

      const obsGroup = new THREE.Group();
      obsGroup.position.set(obs.x, 0, obs.z);
      obsGroup.rotation.y = obs.rotationY || 0;

      if (obs.kind === 'pendopo') {
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(obs.width, 0.7, obs.depth),
          new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.85 })
        );
        base.position.y = 0.35;
        obsGroup.add(base);

        const pillarMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 });
        const px = obs.width * 0.38;
        const pz = obs.depth * 0.38;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 3.8, 8), pillarMat);
            pil.position.set(sx * px, 2.3, sz * pz);
            pil.castShadow = true;
            obsGroup.add(pil);
          }
        }
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(obs.width * 0.82, 2.8, 4),
          new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.7 })
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 5.4;
        roof.castShadow = true;
        obsGroup.add(roof);
      } else if (obs.kind === 'rock') {
        const rockMat = new THREE.MeshStandardMaterial({
          color: 0x44403c,
          roughness: 0.92,
          metalness: 0.06,
        });
        const mainRock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(Math.max(obs.width, obs.depth) * 0.48, 0),
          rockMat
        );
        mainRock.scale.set(1, obs.height / 5.5, 0.9);
        mainRock.position.y = obs.height * 0.42;
        mainRock.castShadow = true;
        mainRock.receiveShadow = true;
        obsGroup.add(mainRock);
      } else {
        const mat = new THREE.MeshStandardMaterial({
          color: obs.color || '#64748b',
          roughness: 0.75,
          metalness: 0.25,
        });
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(obs.width, obs.height, obs.depth),
          mat
        );
        mesh.position.y = obs.height / 2;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        obsGroup.add(mesh);

        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(obs.width + 0.3, 0.35, obs.depth + 0.3),
          new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.4, metalness: 0.5 })
        );
        cap.position.y = obs.height + 0.15;
        obsGroup.add(cap);
      }

      group.add(obsGroup);
    }
  }

  // Jump Ramps & Bridge Approach Ramps
  for (const r of spec.ramps) {
    const rampGrp = new THREE.Group();
    rampGrp.position.set(r.x, getArenaTerrainHeight(arenaId, r.x, r.z), r.z);
    rampGrp.rotation.y = r.rotationY;

    const shape = new THREE.Shape();
    shape.moveTo(-r.length / 2, 0);
    shape.lineTo(r.length / 2, 0);
    shape.lineTo(r.length / 2, r.height);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: r.width,
      bevelEnabled: false,
    });
    geo.translate(0, 0, -r.width / 2);
    geo.rotateY(-Math.PI / 2);

    const isBridgeApproach = r.id.startsWith('kn_r1') || r.id.startsWith('kn_r2');
    const isFlyoverRamp = r.id.startsWith('km_r') || r.id.startsWith('pt_r');
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: isBridgeApproach
          ? bridgeRampTex
          : isFlyoverRamp
          ? asphaltRampTex
          : hazardTex,
        roughness: isBridgeApproach || isFlyoverRamp ? 0.84 : 0.55,
        metalness: isBridgeApproach || isFlyoverRamp ? 0.08 : 0.35,
      })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rampGrp.add(mesh);

    if (isFlyoverRamp) {
      const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 });
      disposables.push(curbMat);
      const slopeAngle = Math.atan2(r.height, r.length);
      const slopeLen = Math.hypot(r.length, r.height);
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, slopeLen), curbMat);
        rail.position.set(sx * (r.width * 0.5 - 0.22), r.height * 0.5 + 0.42, 0);
        rail.rotation.x = -slopeAngle;
        rail.castShadow = true;
        rampGrp.add(rail);
      }
    }

    group.add(rampGrp);
    disposables.push(geo);
  }

  // Explosive Fuel Barrels (Tong BBM)
  const barrelBodyGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.85, 12);
  const barrelRingGeo = new THREE.TorusGeometry(0.76, 0.06, 6, 14);
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.38,
    metalness: 0.65,
  });
  const barrelBandMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.3,
    metalness: 0.7,
  });
  disposables.push(barrelBodyGeo, barrelRingGeo, barrelMat, barrelBandMat);

  for (const b of spec.barrels) {
    const bg = new THREE.Group();
    bg.position.set(b.x, getArenaTerrainHeight(arenaId, b.x, b.z), b.z);
    const cyl = new THREE.Mesh(barrelBodyGeo, barrelMat);
    cyl.position.y = 0.92;
    cyl.castShadow = true;
    bg.add(cyl);

    const ring = new THREE.Mesh(barrelRingGeo, barrelBandMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.92;
    bg.add(ring);

    group.add(bg);
    barrelMeshes.set(b.id, bg);
  }

  // Supply Pickups (5 Regular 3D Weapons / Paluhombo Special Crate / Repair / Nitro)
  for (const p of spec.pickups) {
    const rig = createPickupRig(p, { disposables, maxAnisotropy });
    group.add(rig.root);
    pickupMeshes.set(p.id, rig.root);
    pickupRigs.set(p.id, rig);
  }

  scene.add(group);
  return {
    group,
    barrelMeshes,
    destructibleMeshes,
    pickupMeshes,
    pickupRigs,
    animatedWaterTex,
    mistLayers,
    disposables,
  };
}
