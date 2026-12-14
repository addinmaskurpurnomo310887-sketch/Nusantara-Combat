import * as THREE from 'three';
import { ArenaPickupSpawn, PickupKind, WeaponType } from '../../../types/game';
import { OFFICIAL_SCHOOL_LOGO_SRC } from '../../../components/common/SchoolLogo';

export interface AnimatedPickupRig {
  id: string;
  kind: PickupKind;
  weaponType?: WeaponType;
  root: THREE.Group;
  update: (elapsedSec: number, dt: number) => void;
}

export interface PickupBuildContext {
  disposables: Array<{ dispose: () => void }>;
  maxAnisotropy: number;
}

function buildWeaponPickupModel(
  weaponType: WeaponType,
  disposables: Array<{ dispose: () => void }>
): {
  model: THREE.Group;
  color: number;
  animate: (elapsedSec: number, dt: number) => void;
} {
  const model = new THREE.Group();

  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.36,
    metalness: 0.85,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.18,
    metalness: 0.94,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
    metalness: 0.4,
  });
  disposables.push(gunmetal, chrome, darkMat);

  if (weaponType === 'rocket_launcher') {
    const color = 0xf97316;
    const orangeGlow = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xea580c,
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.6,
    });
    const oliveMat = new THREE.MeshStandardMaterial({
      color: 0x4d7c0f,
      roughness: 0.45,
      metalness: 0.55,
    });
    disposables.push(orangeGlow, oliveMat);

    // Main launcher tube
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.05, 14), oliveMat);
    tube.rotation.z = Math.PI / 2;
    model.add(tube);

    // Flared muzzle shroud & rear venturi
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.34, 14), gunmetal);
    muzzle.rotation.z = Math.PI / 2;
    muzzle.position.x = 0.98;
    model.add(muzzle);

    const venturi = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.35, 0.28, 12), darkMat);
    venturi.rotation.z = Math.PI / 2;
    venturi.position.x = -1.0;
    model.add(venturi);

    // Warhead tip peeking out
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 12), orangeGlow);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 1.2;
    model.add(tip);

    // Optic sight & grip
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.22), orangeGlow);
    sight.position.set(0.2, 0.36, 0.16);
    model.add(sight);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.14), darkMat);
    grip.position.set(0.15, -0.34, 0);
    grip.rotation.z = 0.2;
    model.add(grip);

    // Glow bands
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 16), orangeGlow);
    band.rotation.y = Math.PI / 2;
    band.position.x = 0.5;
    model.add(band);

    model.rotation.z = 0.18;
    return {
      model,
      color,
      animate: (t, dt) => {
        model.rotation.y += dt * 1.9;
        model.position.y = 1.45 + Math.sin(t * 2.6) * 0.22;
        orangeGlow.emissiveIntensity = 0.95 + Math.sin(t * 5) * 0.35;
      },
    };
  }

  if (weaponType === 'missile') {
    const color = 0x38bdf8;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.24,
      metalness: 0.65,
    });
    const noseMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.0,
      roughness: 0.22,
      metalness: 0.7,
    });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    disposables.push(bodyMat, noseMat, flameMat);

    const missileBody = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.75, 14), bodyMat);
    hull.rotation.z = Math.PI / 2;
    missileBody.add(hull);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.56, 14), noseMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 1.14;
    missileBody.add(nose);

    const seeker = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), flameMat);
    seeker.position.x = 1.4;
    missileBody.add(seeker);

    // 4 swept fins
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 0.045), noseMat);
      const a = (i * Math.PI) / 2;
      fin.position.set(-0.62, Math.cos(a) * 0.24, Math.sin(a) * 0.24);
      fin.rotation.x = a;
      missileBody.add(fin);
    }

    const thruster = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.52, 10), flameMat);
    thruster.rotation.z = Math.PI / 2;
    thruster.position.x = -1.12;
    missileBody.add(thruster);

    missileBody.rotation.z = 0.28;
    model.add(missileBody);

    // Special orbital gyro ring around missile
    const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 8, 28), noseMat);
    model.add(gyroRing);

    return {
      model,
      color,
      animate: (t, dt) => {
        model.rotation.y += dt * 2.1;
        model.position.y = 1.55 + Math.sin(t * 3.1) * 0.28;
        missileBody.rotation.x += dt * 3.4;
        gyroRing.rotation.x = t * 2.4;
        gyroRing.rotation.y = t * 1.6;
        thruster.scale.setScalar(0.85 + Math.sin(t * 18) * 0.25);
      },
    };
  }

  if (weaponType === 'machine_gun') {
    const color = 0xfacc15;
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      roughness: 0.28,
      metalness: 0.85,
    });
    disposables.push(brassMat);

    // Receiver body
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.34), gunmetal);
    model.add(receiver);

    // Rotary multi-barrel assembly
    const barrelCluster = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.25, 8), chrome);
      b.rotation.z = Math.PI / 2;
      b.position.set(1.02, Math.cos(a) * 0.09, Math.sin(a) * 0.09);
      barrelCluster.add(b);
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 12), brassMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.x = 1.42;
    barrelCluster.add(collar);
    model.add(barrelCluster);

    // Side ammo drum + belt
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.38), brassMat);
    ammoBox.position.set(-0.05, -0.22, 0.34);
    model.add(ammoBox);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.2), darkMat);
    stock.position.set(-0.68, -0.04, 0);
    model.add(stock);

    model.rotation.z = 0.12;
    return {
      model,
      color,
      animate: (t, dt) => {
        model.rotation.y += dt * 2.0;
        model.position.y = 1.4 + Math.sin(t * 2.7) * 0.2;
        barrelCluster.rotation.x += dt * 7.5;
      },
    };
  }

  if (weaponType === 'land_mine') {
    const color = 0xef4444;
    const dangerGlow = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.4,
    });
    disposables.push(dangerGlow);

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.34, 8), darkMat);
    model.add(disc);

    const armorCap = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.68, 0.14, 8), gunmetal);
    armorCap.position.y = 0.2;
    model.add(armorCap);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), dangerGlow);
    dome.position.y = 0.3;
    model.add(dome);

    const sensorRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 8, 16), dangerGlow);
    sensorRing.rotation.x = Math.PI / 2;
    sensorRing.position.y = 0.24;
    model.add(sensorRing);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.26), chrome);
      prong.position.set(Math.sin(a) * 0.78, 0.06, Math.cos(a) * 0.78);
      prong.rotation.y = a;
      model.add(prong);
    }

    model.rotation.x = 0.35;
    return {
      model,
      color,
      animate: (t, dt) => {
        model.rotation.y += dt * 1.8;
        model.position.y = 1.35 + Math.sin(t * 2.9) * 0.22;
        dangerGlow.emissiveIntensity = 0.85 + Math.abs(Math.sin(t * 6)) * 1.1;
      },
    };
  }

  // energy_cannon (Fictional high-tech plasma cannon with special light effect)
  const color = 0x22d3ee;
  const energyMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.75,
    roughness: 0.12,
    metalness: 0.4,
  });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc });
  disposables.push(energyMat, coreMat);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.56), darkMat);
  model.add(chassis);

  for (const zOff of [-0.22, 0.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.12), chrome);
    rail.position.set(0.58, 0.08, zOff);
    model.add(rail);
  }

  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 1), coreMat);
  orb.position.set(0.7, 0.08, 0);
  model.add(orb);

  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28 - i * 0.03, 0.035, 8, 18), energyMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(0.45 + i * 0.36, 0.08, 0);
    model.add(ring);
    rings.push(ring);
  }

  const muzzleHalo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 8, 22), coreMat);
  muzzleHalo.rotation.y = Math.PI / 2;
  muzzleHalo.position.set(1.32, 0.08, 0);
  model.add(muzzleHalo);

  model.rotation.z = 0.14;
  return {
    model,
    color,
    animate: (t, dt) => {
      model.rotation.y += dt * 2.1;
      model.position.y = 1.5 + Math.sin(t * 2.8) * 0.24;
      orb.rotation.x += dt * 4;
      orb.rotation.y += dt * 5;
      orb.scale.setScalar(0.9 + Math.sin(t * 8) * 0.18);
      rings.forEach((r, idx) => {
        r.rotation.x = t * (3 + idx);
      });
      energyMat.emissiveIntensity = 1.4 + Math.sin(t * 7) * 0.55;
    },
  };
}

let cachedLogoTexture: THREE.Texture | null = null;

function getSchoolLogoTexture(maxAnisotropy: number): THREE.Texture {
  if (!cachedLogoTexture) {
    const loader = new THREE.TextureLoader();
    cachedLogoTexture = loader.load(OFFICIAL_SCHOOL_LOGO_SRC);
    cachedLogoTexture.colorSpace = THREE.SRGBColorSpace;
    cachedLogoTexture.anisotropy = Math.max(1, maxAnisotropy);
  }
  return cachedLogoTexture;
}

function buildPaluhomboSpecialCrate(
  disposables: Array<{ dispose: () => void }>,
  maxAnisotropy: number
): {
  model: THREE.Group;
  color: number;
  animate: (elapsedSec: number, dt: number) => void;
} {
  const color = 0x22c55e;
  const model = new THREE.Group();

  const greenMetal = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    emissive: 0x14532d,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.62,
  });
  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.5,
  });
  const logoTex = getSchoolLogoTexture(maxAnisotropy);
  const logoMat = new THREE.MeshStandardMaterial({
    map: logoTex,
    roughness: 0.28,
    metalness: 0.12,
    emissive: 0x052e16,
    emissiveIntensity: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const auraBeamMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particleMat = new THREE.MeshBasicMaterial({
    color: 0x86efac,
    transparent: true,
    opacity: 0.9,
  });

  disposables.push(greenMetal, neonTrimMat, logoMat, auraBeamMat, particleMat);

  // Core green crate
  const crateSize = 1.65;
  const crate = new THREE.Mesh(new THREE.BoxGeometry(crateSize, crateSize, crateSize), greenMetal);
  crate.castShadow = true;
  model.add(crate);

  // Glowing green corner pillars & top/bottom trim bars
  const barGeo = new THREE.BoxGeometry(crateSize + 0.1, 0.14, crateSize + 0.1);
  const topTrim = new THREE.Mesh(barGeo, neonTrimMat);
  topTrim.position.y = crateSize / 2;
  const botTrim = new THREE.Mesh(barGeo, neonTrimMat);
  botTrim.position.y = -crateSize / 2;
  model.add(topTrim, botTrim);

  const cornerGeo = new THREE.BoxGeometry(0.16, crateSize + 0.12, 0.16);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const col = new THREE.Mesh(cornerGeo, neonTrimMat);
      col.position.set(sx * (crateSize / 2), 0, sz * (crateSize / 2));
      model.add(col);
    }
  }
  disposables.push(barGeo, cornerGeo);

  // Official SDN Paluhombo 02 Logo texture mounted clearly on all 4 vertical sides + top!
  const plaqueGeo = new THREE.PlaneGeometry(1.24, 1.24);
  const halfOffset = crateSize / 2 + 0.02;
  const sides: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [
    { pos: [0, 0, halfOffset], rot: [0, 0, 0] },
    { pos: [0, 0, -halfOffset], rot: [0, Math.PI, 0] },
    { pos: [halfOffset, 0, 0], rot: [0, Math.PI / 2, 0] },
    { pos: [-halfOffset, 0, 0], rot: [0, -Math.PI / 2, 0] },
    { pos: [0, halfOffset + 0.05, 0], rot: [-Math.PI / 2, 0, 0] },
  ];
  for (const s of sides) {
    const plaque = new THREE.Mesh(plaqueGeo, logoMat);
    plaque.position.set(...s.pos);
    plaque.rotation.set(...s.rot);
    model.add(plaque);
  }
  disposables.push(plaqueGeo);

  // Green PointLight & soft additive beacon column
  const greenLight = new THREE.PointLight(0x22c55e, 4.2, 16, 1.6);
  greenLight.position.set(0, 0.4, 0);
  model.add(greenLight);

  const beamGeo = new THREE.CylinderGeometry(0.9, 1.25, 4.6, 16, 1, true);
  const beam = new THREE.Mesh(beamGeo, auraBeamMat);
  beam.position.y = 1.0;
  model.add(beam);
  disposables.push(beamGeo);

  // Orbiting emerald particle crystals around the special crate
  const particleGeo = new THREE.OctahedronGeometry(0.11, 0);
  disposables.push(particleGeo);
  const particles: Array<{ mesh: THREE.Mesh; phase: number; radius: number }> = [];
  for (let i = 0; i < 8; i++) {
    const pm = new THREE.Mesh(particleGeo, particleMat);
    model.add(pm);
    particles.push({
      mesh: pm,
      phase: (i / 8) * Math.PI * 2,
      radius: 1.25 + (i % 2) * 0.25,
    });
  }

  return {
    model,
    color,
    animate: (t, dt) => {
      model.rotation.y += dt * 0.9;
      model.position.y = 1.65 + Math.sin(t * 2.1) * 0.32;
      neonTrimMat.emissiveIntensity = 1.15 + Math.sin(t * 4.5) * 0.4;
      auraBeamMat.opacity = 0.14 + Math.sin(t * 3.5) * 0.06;
      greenLight.intensity = 3.6 + Math.sin(t * 4.5) * 1.1;

      for (const pt of particles) {
        const angle = t * 1.7 + pt.phase;
        const cycle = ((t * 0.65 + pt.phase / (Math.PI * 2)) % 1);
        pt.mesh.position.set(
          Math.cos(angle) * pt.radius,
          -0.8 + cycle * 2.6,
          Math.sin(angle) * pt.radius
        );
        pt.mesh.rotation.y += dt * 3;
        pt.mesh.scale.setScalar(Math.sin(cycle * Math.PI) * 1.15 + 0.15);
      }
    },
  };
}

export function createPickupRig(
  p: ArenaPickupSpawn,
  ctx: PickupBuildContext
): AnimatedPickupRig {
  const root = new THREE.Group();
  root.position.set(p.x, p.y ?? 0, p.z);

  let model: THREE.Group;
  let color: number;
  let animateModel: (elapsedSec: number, dt: number) => void;

  if (p.kind === 'weapon' && p.weaponType) {
    const res = buildWeaponPickupModel(p.weaponType, ctx.disposables);
    model = res.model;
    color = res.color;
    animateModel = res.animate;
  } else if (p.kind === 'special') {
    const res = buildPaluhomboSpecialCrate(ctx.disposables, ctx.maxAnisotropy);
    model = res.model;
    color = res.color;
    animateModel = res.animate;
  } else if (p.kind === 'repair') {
    color = 0x10b981;
    model = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x059669,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });
    const crossMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    ctx.disposables.push(boxMat, crossMat);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.9, 1.15), boxMat);
    model.add(box);
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 1.2), crossMat);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 1.2), crossMat);
    model.add(c1, c2);
    animateModel = (t, dt) => {
      model.rotation.y += dt * 1.7;
      model.position.y = 1.3 + Math.sin(t * 2.5) * 0.2;
    };
  } else {
    // Nitro
    color = 0x38bdf8;
    model = new THREE.Group();
    const nitroMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.6,
    });
    ctx.disposables.push(nitroMat);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.25, 12), nitroMat);
    tank.rotation.z = 0.35;
    model.add(tank);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.35, 10), nitroMat);
    cap.position.set(-0.26, 0.68, 0);
    cap.rotation.z = 0.35;
    model.add(cap);
    animateModel = (t, dt) => {
      model.rotation.y += dt * 2.2;
      model.position.y = 1.35 + Math.sin(t * 3.0) * 0.22;
    };
  }

  root.add(model);

  // Ground luminous beacon ring + weapon pillar halo
  const ringMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: p.kind === 'special' ? 0.9 : 0.6,
  });
  const ringGeo = new THREE.RingGeometry(
    p.kind === 'special' ? 1.55 : 1.1,
    p.kind === 'special' ? 2.25 : 1.5,
    24
  );
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  root.add(ring);

  // Light aura column for weapon pickups
  let weaponGlow: THREE.Mesh | null = null;
  if (p.kind === 'weapon') {
    const glowMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowGeo = new THREE.CylinderGeometry(0.75, 1.15, 2.7, 14, 1, true);
    weaponGlow = new THREE.Mesh(glowGeo, glowMat);
    weaponGlow.position.y = 1.35;
    root.add(weaponGlow);
    ctx.disposables.push(glowMat, glowGeo);
  }

  ctx.disposables.push(ringMat, ringGeo);

  return {
    id: p.id,
    kind: p.kind,
    weaponType: p.weaponType,
    root,
    update: (elapsedSec, dt) => {
      animateModel(elapsedSec, dt);
      const pulse = 1 + Math.sin(elapsedSec * 4) * 0.08;
      ring.scale.setScalar(pulse);
      if (weaponGlow) {
        weaponGlow.rotation.y -= dt * 1.2;
      }
    },
  };
}

export function createLandMineTrapMesh(): THREE.Group {
  const grp = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.65,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.26, 8), baseMat);
  disc.position.y = 0.13;
  grp.add(disc);

  const sensor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), glowMat);
  sensor.position.y = 0.28;
  grp.add(sensor);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.18, 18),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  grp.add(ring);

  return grp;
}
