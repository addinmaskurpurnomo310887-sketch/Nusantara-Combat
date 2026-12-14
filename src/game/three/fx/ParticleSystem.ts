import * as THREE from 'three';

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  gravity: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class ParticleSystem {
  private group = new THREE.Group();
  private maxParticles: number;
  private particles: BurstParticle[] = [];
  private activeCount = 0;
  private sharedGeo = new THREE.DodecahedronGeometry(0.45, 0);
  private instMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private instMesh: THREE.InstancedMesh;

  private shockwaveGeo = new THREE.RingGeometry(0.8, 1.35, 20);
  private rings: ShockwaveRing[] = [];

  constructor(scene: THREE.Scene, poolSize = 64) {
    this.maxParticles = Math.max(24, poolSize);
    scene.add(this.group);

    this.instMesh = new THREE.InstancedMesh(this.sharedGeo, this.instMat, this.maxParticles);
    this.instMesh.frustumCulled = false;
    this.instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        startScale: 1,
        gravity: 9.8,
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.instMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(0xf97316);
      this.instMesh.setColorAt(i, _color);
    }
    this.instMesh.instanceMatrix.needsUpdate = true;
    if (this.instMesh.instanceColor) this.instMesh.instanceColor.needsUpdate = true;
    this.group.add(this.instMesh);

    // Compact 6-ring pool for explosion shockwaves
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({
        mesh,
        life: 0,
        maxLife: 0.38,
        startScale: 0.5,
        endScale: 5,
      });
    }
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life: number,
    scale = 1,
    gravity = 9.8
  ): void {
    // Cap burst count automatically under heavy load so framerate stays smooth
    const allowed = this.activeCount > this.maxParticles * 0.7 ? Math.min(count, 4) : count;
    let spawned = 0;
    let colorDirty = false;
    _color.setHex(colorHex);

    for (let i = 0; i < this.maxParticles && spawned < allowed; i++) {
      const p = this.particles[i];
      if (p.active) continue;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.7;
      const spd = speed * (0.4 + Math.random() * 0.8);

      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * Math.sin(phi) * spd;
      p.vy = Math.cos(phi) * spd + 2;
      p.vz = Math.sin(theta) * Math.sin(phi) * spd;
      p.life = life * (0.7 + Math.random() * 0.5);
      p.maxLife = p.life;
      p.startScale = scale * (0.7 + Math.random() * 0.6);
      p.gravity = gravity;

      this.instMesh.setColorAt(i, _color);
      colorDirty = true;
      spawned++;
      this.activeCount++;
    }

    if (colorDirty && this.instMesh.instanceColor) {
      this.instMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnExplosion(x: number, y: number, z: number, radius = 10): void {
    const scale = Math.max(1.0, radius * 0.17);
    this.spawnBurst(x, y + 0.5, z, 0xf97316, 8, 14, 0.52, scale * 1.25, 4);
    this.spawnBurst(x, y + 0.5, z, 0xfacc15, 5, 18, 0.34, scale * 0.9, 6);
    this.spawnBurst(x, y + 1.0, z, 0x334155, 5, 8, 0.82, scale * 1.45, -2.2);

    for (const ring of this.rings) {
      if (!ring.mesh.visible) {
        ring.life = 0.36;
        ring.maxLife = 0.36;
        ring.startScale = 0.5;
        ring.endScale = radius * 0.68;
        ring.mesh.position.set(x, 0.22, z);
        ring.mesh.scale.setScalar(0.5);
        (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
        ring.mesh.visible = true;
        break;
      }
    }
  }

  public update(dt: number): void {
    let matrixDirty = false;
    let active = 0;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.instMesh.setMatrixAt(i, _dummy.matrix);
        matrixDirty = true;
        continue;
      }

      active++;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.15, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const t = 1 - p.life / p.maxLife;
      const sc = Math.max(0.02, THREE.MathUtils.lerp(p.startScale, 0.02, t));
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(t * 2.5, t * 1.8, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      this.instMesh.setMatrixAt(i, _dummy.matrix);
      matrixDirty = true;
    }

    this.activeCount = active;
    if (matrixDirty) {
      this.instMesh.instanceMatrix.needsUpdate = true;
    }

    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.mesh.visible = false;
        continue;
      }
      const t = 1 - ring.life / ring.maxLife;
      ring.mesh.scale.setScalar(THREE.MathUtils.lerp(ring.startScale, ring.endScale, t));
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - t));
    }
  }

  public dispose(): void {
    this.sharedGeo.dispose();
    this.instMat.dispose();
    this.shockwaveGeo.dispose();
    for (const ring of this.rings) {
      (ring.mesh.material as THREE.Material).dispose();
    }
    this.group.clear();
  }
}
