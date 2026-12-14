import * as THREE from 'three';
import { ArenaObstacle } from '../../../types/game';
import { createCorrugatedTexture, createHazardStripeTexture } from '../materials';

export function isCommonCoverKind(kind: ArenaObstacle['kind']): boolean {
  return (
    kind === 'pohon_besar' ||
    kind === 'bukit' ||
    kind === 'dinding' ||
    kind === 'rock' ||
    kind === 'container'
  );
}

/**
 * Builds tactical cover obstacles shared across all Nusantara Combat arenas:
 * - 'pohon_besar': Large Indonesian banyan/trembesi tree with thick trunk, buttress roots, & multi-tier canopy
 * - 'bukit': Layered rocky/grassy earthen hillock providing natural elevation shield
 * - 'dinding': Reinforced concrete & masonry defensive cover wall with buttresses & hazard trim
 * - 'rock' / 'container': General rock outcrop and corrugated shipping container
 */
export function buildCommonCoverObstacle(
  obs: ArenaObstacle,
  groundY: number,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, groundY, obs.z);
  g.rotation.y = obs.rotationY || 0;

  if (obs.kind === 'pohon_besar') {
    const trunkR = Math.max(0.95, Math.min(obs.width, obs.depth) * 0.24);
    const trunkH = Math.max(3.6, obs.height * 0.56);

    const barkMat = new THREE.MeshStandardMaterial({
      color: 0x4b3621,
      roughness: 0.94,
      metalness: 0.04,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x365314,
      roughness: 0.9,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#15803d',
      roughness: 0.84,
      metalness: 0.04,
    });
    const deepCanopyMat = new THREE.MeshStandardMaterial({
      color: '#14532d',
      roughness: 0.86,
      metalness: 0.04,
    });
    disposables.push(barkMat, mossMat, canopyMat, deepCanopyMat);

    // Mossy root base mound
    const moundGeo = new THREE.CylinderGeometry(trunkR * 1.65, trunkR * 2.15, 0.65, 10);
    const mound = new THREE.Mesh(moundGeo, mossMat);
    mound.position.y = 0.32;
    mound.receiveShadow = true;
    g.add(mound);
    disposables.push(moundGeo);

    // Main sturdy trunk (thick enough to cleanly block vehicles & gunfire)
    const trunkGeo = new THREE.CylinderGeometry(trunkR * 0.78, trunkR * 1.12, trunkH, 10);
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = trunkH * 0.5;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);
    disposables.push(trunkGeo);

    // 4 flared root buttresses for unmistakable solid silhouette
    const rootGeo = new THREE.BoxGeometry(trunkR * 0.52, trunkH * 0.42, trunkR * 1.45);
    disposables.push(rootGeo);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.35;
      const root = new THREE.Mesh(rootGeo, barkMat);
      root.position.set(Math.sin(ang) * trunkR * 0.95, trunkH * 0.16, Math.cos(ang) * trunkR * 0.95);
      root.rotation.y = ang;
      root.rotation.x = 0.32;
      root.castShadow = true;
      g.add(root);
    }

    // 3 diverging upper boughs
    const branchGeo = new THREE.CylinderGeometry(trunkR * 0.24, trunkR * 0.42, trunkH * 0.52, 7);
    disposables.push(branchGeo);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const br = new THREE.Mesh(branchGeo, barkMat);
      br.position.set(Math.sin(ang) * trunkR * 0.95, trunkH * 0.92, Math.cos(ang) * trunkR * 0.95);
      br.rotation.y = ang;
      br.rotation.z = -0.45;
      br.castShadow = true;
      g.add(br);
    }

    // Multi-cluster lush tropical canopy
    const crownSpan = Math.max(obs.width, obs.depth) * 0.65;
    const mainCrownGeo = new THREE.DodecahedronGeometry(crownSpan * 0.62, 1);
    const subCrownGeo = new THREE.DodecahedronGeometry(crownSpan * 0.46, 1);
    disposables.push(mainCrownGeo, subCrownGeo);

    const mainCrown = new THREE.Mesh(mainCrownGeo, canopyMat);
    mainCrown.scale.set(1.15, 0.72, 1.15);
    mainCrown.position.set(0, trunkH + crownSpan * 0.26, 0);
    mainCrown.castShadow = true;
    mainCrown.receiveShadow = true;
    g.add(mainCrown);

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const sub = new THREE.Mesh(subCrownGeo, i % 2 === 0 ? deepCanopyMat : canopyMat);
      sub.scale.set(1.1, 0.74, 1.05);
      sub.position.set(
        Math.sin(ang) * crownSpan * 0.48,
        trunkH + crownSpan * 0.08 + (i % 2) * 0.4,
        Math.cos(ang) * crownSpan * 0.48
      );
      sub.castShadow = true;
      g.add(sub);
    }

    return g;
  }

  if (obs.kind === 'bukit') {
    const earthMat = new THREE.MeshStandardMaterial({
      color: 0x57534e,
      roughness: 0.94,
      metalness: 0.05,
    });
    const grassMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#3f6212',
      roughness: 0.9,
      metalness: 0.04,
    });
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0x44403c,
      roughness: 0.92,
      metalness: 0.06,
    });
    disposables.push(earthMat, grassMat, boulderMat);

    // Lower terraced stone/earth base
    const baseGeo = new THREE.CylinderGeometry(
      obs.width * 0.36,
      obs.width * 0.54,
      obs.height * 0.52,
      9
    );
    const base = new THREE.Mesh(baseGeo, earthMat);
    base.scale.set(1, 1, obs.depth / Math.max(0.1, obs.width));
    base.position.y = obs.height * 0.26;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Upper grassy ridge dome
    const crestGeo = new THREE.CylinderGeometry(
      obs.width * 0.16,
      obs.width * 0.37,
      obs.height * 0.48,
      9
    );
    const crest = new THREE.Mesh(crestGeo, grassMat);
    crest.scale.set(1, 1, obs.depth / Math.max(0.1, obs.width));
    crest.position.y = obs.height * 0.72;
    crest.castShadow = true;
    crest.receiveShadow = true;
    g.add(crest);

    // Flanking outcrop boulders anchoring the hillock
    const rockGeo = new THREE.DodecahedronGeometry(Math.min(obs.width, obs.depth) * 0.22, 0);
    disposables.push(baseGeo, crestGeo, rockGeo);
    for (let i = 0; i < 3; i++) {
      const ang = i * 2.1 + 0.4;
      const r = new THREE.Mesh(rockGeo, boulderMat);
      r.position.set(
        Math.cos(ang) * obs.width * 0.34,
        obs.height * 0.28,
        Math.sin(ang) * obs.depth * 0.32
      );
      r.rotation.set(i * 0.4, ang, 0.2);
      r.castShadow = true;
      r.receiveShadow = true;
      g.add(r);
    }

    return g;
  }

  if (obs.kind === 'dinding') {
    const hazardTex = createHazardStripeTexture(maxAnisotropy);
    const wallMat = new THREE.MeshStandardMaterial({
      color: obs.color || '#64748b',
      roughness: 0.82,
      metalness: 0.16,
    });
    const darkConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.85,
      metalness: 0.2,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.45,
      metalness: 0.3,
    });
    disposables.push(hazardTex, wallMat, darkConcreteMat, hazardMat);

    const wallGeo = new THREE.BoxGeometry(obs.width, obs.height, obs.depth);
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = obs.height * 0.5;
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);

    // Footing plinth
    const plinthGeo = new THREE.BoxGeometry(obs.width + 0.35, 0.42, obs.depth + 0.45);
    const plinth = new THREE.Mesh(plinthGeo, darkConcreteMat);
    plinth.position.y = 0.21;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Coping beam with industrial hazard stripe
    const copingGeo = new THREE.BoxGeometry(obs.width + 0.28, 0.34, obs.depth + 0.28);
    const coping = new THREE.Mesh(copingGeo, hazardMat);
    coping.position.y = obs.height - 0.14;
    coping.castShadow = true;
    g.add(coping);

    // Reinforcing vertical buttresses along the long span
    const alongX = obs.width >= obs.depth;
    const span = alongX ? obs.width : obs.depth;
    const ribCount = span >= 10 ? 3 : 2;
    const ribGeo = new THREE.BoxGeometry(
      alongX ? 0.55 : obs.width + 0.5,
      obs.height * 0.88,
      alongX ? obs.depth + 0.5 : 0.55
    );
    disposables.push(wallGeo, plinthGeo, copingGeo, ribGeo);
    for (let i = 0; i < ribCount; i++) {
      const off = -span * 0.34 + (i / (ribCount - 1)) * span * 0.68;
      const rib = new THREE.Mesh(ribGeo, darkConcreteMat);
      rib.position.set(alongX ? off : 0, obs.height * 0.44, alongX ? 0 : off);
      rib.castShadow = true;
      g.add(rib);
    }

    return g;
  }

  if (obs.kind === 'container') {
    const tex = createCorrugatedTexture(obs.color || '#b91c1c', maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.52,
      metalness: 0.45,
    });
    const geo = new THREE.BoxGeometry(obs.width, obs.height, obs.depth);
    const box = new THREE.Mesh(geo, mat);
    box.position.y = obs.height * 0.5;
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);
    disposables.push(tex, mat, geo);
    return g;
  }

  // 'rock'
  const rockMat = new THREE.MeshStandardMaterial({
    color: obs.color || '#44403c',
    roughness: 0.92,
    metalness: 0.06,
  });
  const mainGeo = new THREE.DodecahedronGeometry(Math.max(obs.width, obs.depth) * 0.48, 0);
  const subGeo = new THREE.DodecahedronGeometry(Math.min(obs.width, obs.depth) * 0.32, 0);
  const mainRock = new THREE.Mesh(mainGeo, rockMat);
  mainRock.scale.set(1, obs.height / 5.5, 0.9);
  mainRock.position.y = obs.height * 0.42;
  mainRock.castShadow = true;
  mainRock.receiveShadow = true;

  const subRock = new THREE.Mesh(subGeo, rockMat);
  subRock.position.set(obs.width * 0.25, obs.height * 0.24, -obs.depth * 0.18);
  subRock.castShadow = true;
  g.add(mainRock, subRock);
  disposables.push(rockMat, mainGeo, subGeo);
  return g;
}
