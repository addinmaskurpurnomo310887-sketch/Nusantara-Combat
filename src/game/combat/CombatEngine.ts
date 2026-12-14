import * as THREE from 'three';
import {
  AiDifficulty,
  ArenaId,
  BarrelState,
  CameraAngleMode,
  CombatInput,
  CombatantSnapshot,
  DestructibleState,
  ExplorationAiOption,
  GameMode,
  KillFeedItem,
  LandMineSnapshot,
  MatchRecord,
  PickupKind,
  PickupState,
  ProjectileSnapshot,
  SpecialWeaponType,
  StudentSession,
  VehicleId,
  WeaponType,
} from '../../types/game';
import { ARENAS, WEAPON_PICKUP_CATALOG } from '../../data/arenas';
import { VEHICLES } from '../../data/vehicles';
import {
  afterDraw,
  applyStudioEnvironment,
  createContactShadowTexture,
  createOptimizedRenderer,
  detectSoftwareGl,
  isMobileViewport,
} from '../three/materials';
import { buildArenaScene } from '../three/arenas/ArenaBuilder';
import { LawuMistLayer } from '../three/arenas/PegununganLawuBuilder';
import {
  arenaHasTerrain,
  getArenaForwardSlope,
  getArenaSurfaceProfile,
  getArenaTerrainHeight,
} from '../../data/mountainTerrain';
import { AnimatedPickupRig, createLandMineTrapMesh } from '../three/weapons/PickupMeshBuilder';
import { buildVehicleModel, VehicleVisualRig } from '../three/vehicles/VehicleMeshBuilder';
import { ParticleSystem } from '../three/fx/ParticleSystem';
import {
  BotMemory,
  computePassiveRoamInput,
  computeSmartBotInput,
  createBotMemory,
} from '../ai/BotController';
import { audioEngine } from '../../audio/AudioEngine';
import { MatchStatePayload } from '../../services/api';
import { hasCoverBetween } from './CoverOcclusion';

const WEAPON_KEYS: WeaponType[] = [
  'rocket_launcher',
  'missile',
  'machine_gun',
  'land_mine',
  'energy_cannon',
];

export interface HudScoreboardEntry {
  id: string;
  name: string;
  nomorAbsen?: string;
  hp: number;
  maxHp: number;
  eliminations: number;
  alive: boolean;
  vehicleId: VehicleId;
  armed: boolean;
}

export interface HudPickupNotification {
  id: string;
  kind: 'weapon' | 'special' | 'repair' | 'nitro';
  weaponType?: WeaponType;
  title: string;
  subtitle: string;
  expiresAt: number;
}

export interface HudStateSnapshot {
  player: CombatantSnapshot | null;
  aliveCount: number;
  totalCount: number;
  elapsedSec: number;
  radarBlips: Array<{ id: string; x: number; z: number; isPlayer: boolean; alive: boolean }>;
  pickupBlips?: Array<{ id: string; kind: PickupKind; x: number; z: number }>;
  cameraMode?: CameraAngleMode;
  killFeed: KillFeedItem[];
  scoreboard: HudScoreboardEntry[];
  pickupNotification: HudPickupNotification | null;
}

export interface CombatEngineOptions {
  container: HTMLElement;
  arenaId: ArenaId;
  mode: GameMode;
  aiDifficulty?: AiDifficulty;
  explorationAi?: ExplorationAiOption;
  cameraMode?: CameraAngleMode;
  localPlayerId: string;
  student: StudentSession;
  vehicleId: VehicleId;
  initialCombatants?: CombatantSnapshot[];
  onHudUpdate: (hud: HudStateSnapshot) => void;
  onCameraModeChange?: (mode: CameraAngleMode) => void;
  onMatchFinish: (record: MatchRecord, combatants: CombatantSnapshot[]) => void;
  onSendMultiplayerInput?: (input: CombatInput) => void;
}

// Reusable module-scope math objects (zero GC in loop)
const _camDesired = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _flashColor = new THREE.Color(0xffffff);
const _origColor = new THREE.Color();

interface LocalCombatant extends CombatantSnapshot {
  fireCooldown: number;
  fireMaxCooldown: number;
  missileCooldown: number;
  missileMaxCooldown: number;
  specialCooldown: number;
  survivedSec: number;
  placement: number;
  aiMem?: BotMemory;
}

interface LocalProjectile extends ProjectileSnapshot {
  ttl: number;
}

export class CombatEngine {
  private opts: CombatEngineOptions;
  private aiDifficulty: AiDifficulty;
  private explorationAi: ExplorationAiOption;
  private cameraMode: CameraAngleMode = 'chase';
  private isSoftwareGl = detectSoftwareGl();
  private isMobile = isMobileViewport();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private keyLight!: THREE.DirectionalLight;
  private keyLightOffset = new THREE.Vector3();
  private particles: ParticleSystem;
  private envTex: THREE.Texture;
  private contactShadowTex: THREE.Texture;

  private vehicleRigs = new Map<string, VehicleVisualRig>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private mineMeshes = new Map<string, THREE.Group>();
  private barrelMeshes = new Map<string, THREE.Group>();
  private destructibleMeshes = new Map<string, THREE.Group>();
  private pickupMeshes = new Map<string, THREE.Group>();
  private pickupRigs = new Map<string, AnimatedPickupRig>();
  private animatedWaterTex?: THREE.Texture;
  private mistLayers: LawuMistLayer[] = [];
  private arenaDisposables: Array<{ dispose: () => void }> = [];

  private combatants: LocalCombatant[] = [];
  private projectiles: LocalProjectile[] = [];
  private mines: LandMineSnapshot[] = [];
  private barrels: BarrelState[] = [];
  private destructibles = new Map<string, DestructibleState>();
  private destroyedIds = new Set<string>();
  private pickups: PickupState[] = [];
  private explorePickupCooldowns = new Map<string, number>();
  private eliminationOrder: string[] = [];
  private killFeed: KillFeedItem[] = [];
  private pickupNotification: HudPickupNotification | null = null;

  private input: CombatInput = {
    throttle: 0,
    steer: 0,
    firePrimary: false,
    fireMissile: false,
    fireSpecial: false,
    nitro: false,
    handbrake: false,
  };
  private touchInput: CombatInput = { ...this.input };
  private keys = new Set<string>();

  private paused = false;
  private finished = false;
  private elapsedSec = 0;
  private steerSensitivity = 1.0;
  private smoothedSteer = 0;
  private hitstopTimer = 0;
  private cameraShake = 0;
  private hudThrottle = 0;
  private mpInputThrottle = 0;
  private perfFrameAccum = 0;
  private perfFrameCount = 0;
  private perfReducedDpr = false;

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  private projBulletGeo = new THREE.SphereGeometry(0.32, 8, 8);
  private projRocketGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.35, 8);
  private projMissileGeo = new THREE.CylinderGeometry(0.16, 0.18, 1.55, 10);
  private projEnergyGeo = new THREE.OctahedronGeometry(0.42, 1);
  private projSuperMissileGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.75, 10);
  private projBarrageGeo = new THREE.ConeGeometry(0.24, 1.35, 6);
  private projSonicGeo = new THREE.TorusGeometry(0.75, 0.16, 8, 16);
  private projStormGeo = new THREE.SphereGeometry(0.55, 10, 10);
  private projBulletMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private projRocketMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private projMissileMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private projEnergyMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  private projSuperMissileMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private projBarrageMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  private projSonicMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private projStormMat = new THREE.MeshBasicMaterial({ color: 0x7c3aed });

  constructor(opts: CombatEngineOptions) {
    this.opts = opts;
    this.aiDifficulty = opts.aiDifficulty ?? 'easy';
    this.explorationAi = opts.explorationAi ?? 'none';
    this.cameraMode = opts.cameraMode ?? 'chase';
    this.renderer = createOptimizedRenderer(opts.container, this.isSoftwareGl);
    this.envTex = applyStudioEnvironment(this.renderer, this.scene);
    this.contactShadowTex = createContactShadowTexture();

    const w = opts.container.clientWidth || window.innerWidth;
    const h = opts.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.5, 420);
    this.camera.position.set(0, 14, -22);

    this.setupLighting();

    const arenaRes = buildArenaScene(
      opts.arenaId,
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.barrelMeshes = arenaRes.barrelMeshes;
    this.destructibleMeshes = arenaRes.destructibleMeshes;
    this.pickupMeshes = arenaRes.pickupMeshes;
    this.pickupRigs = arenaRes.pickupRigs;
    this.animatedWaterTex = arenaRes.animatedWaterTex;
    this.mistLayers = arenaRes.mistLayers || [];
    this.arenaDisposables = arenaRes.disposables;

    for (const obs of ARENAS[opts.arenaId].obstacles) {
      if (obs.destructible) {
        const maxHp = obs.maxHp ?? 32;
        this.destructibles.set(obs.id, {
          id: obs.id,
          intact: true,
          hp: maxHp,
          maxHp,
        });
      }
    }

    this.particles = new ParticleSystem(this.scene, this.isMobile ? 52 : 90);

    if (opts.mode === 'solo_ai' || opts.mode === 'exploration') {
      this.initSoloSimulation();
    } else if (opts.initialCombatants) {
      this.syncCombatantsFromServer(opts.initialCombatants);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    this.clock.start();
    this.tick();
  }

  private setupLighting(): void {
    const isPortDusk = this.opts.arenaId === 'pelabuhan_nusantara';
    const isPantura = this.opts.arenaId === 'pantura_racing_war';
    const isMountain = this.opts.arenaId === 'pegunungan_lawu';
    const isBrightDaylight =
      this.opts.arenaId === 'kampung_nusantara' ||
      this.opts.arenaId === 'kota_metropolitan' ||
      isPantura ||
      isMountain;
    const isCity = this.opts.arenaId === 'kota_metropolitan';
    const key = new THREE.DirectionalLight(
      isPortDusk
        ? 0xffb570
        : isMountain
        ? 0xffe7ba
        : isBrightDaylight
        ? 0xfffbeb
        : 0xfff1d6,
      isPortDusk ? 1.75 : isMountain ? 2.35 : isCity ? 2.15 : isBrightDaylight ? 2.3 : 1.75
    );
    key.position.set(
      isPortDusk ? -92 : isMountain ? 88 : isBrightDaylight ? 78 : 55,
      isPortDusk ? 44 : isMountain ? 92 : isBrightDaylight ? 120 : 85,
      isPortDusk ? 40 : isMountain ? 58 : isBrightDaylight ? 52 : 45
    );
    key.castShadow = !this.isSoftwareGl;
    const mapSize = this.isMobile || this.isSoftwareGl ? 1024 : (isBrightDaylight || isPortDusk ? 2048 : 1024);
    key.shadow.mapSize.set(mapSize, mapSize);
    const bound = this.isMobile
      ? 78
      : isPantura
      ? 156
      : isPortDusk
      ? 142
      : isBrightDaylight
      ? 144
      : 95;
    key.shadow.camera.left = -bound;
    key.shadow.camera.right = bound;
    key.shadow.camera.top = bound;
    key.shadow.camera.bottom = -bound;
    key.shadow.camera.near = 10;
    key.shadow.camera.far = isBrightDaylight || isPortDusk ? 310 : 230;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.keyLight = key;
    this.keyLightOffset.copy(key.position);
    this.scene.add(key);
    this.scene.add(key.target);

    const hemi = new THREE.HemisphereLight(
      isPortDusk
        ? 0x7ca6d9
        : isMountain
        ? 0xbbe0fa
        : isCity
        ? 0xdbeafe
        : isBrightDaylight
        ? 0xbae6fd
        : 0x93c5fd,
      isPortDusk
        ? 0x1e293b
        : isMountain
        ? 0x2c4228
        : isCity
        ? 0x475569
        : isBrightDaylight
        ? 0x4d7c0f
        : 0x334155,
      isPortDusk ? 0.88 : isMountain ? 0.92 : isCity ? 0.88 : isBrightDaylight ? 0.95 : 0.72
    );
    this.scene.add(hemi);

    const rim = new THREE.DirectionalLight(
      isPortDusk
        ? 0x38bdf8
        : isMountain
        ? 0xdbeafe
        : isCity
        ? 0xbae6fd
        : isBrightDaylight
        ? 0xfde68a
        : 0x60a5fa,
      isPortDusk ? 0.72 : isMountain ? 0.54 : isBrightDaylight ? 0.48 : 0.55
    );
    rim.position.set(isPortDusk ? 95 : -72, isPortDusk ? 38 : 42, isPortDusk ? -58 : -68);
    this.scene.add(rim);
  }

  private initSoloSimulation(): void {
    const arena = ARENAS[this.opts.arenaId];
    this.barrels = arena.barrels.map((b) => ({
      id: b.id,
      x: b.x,
      z: b.z,
      intact: true,
      respawnTimer: 0,
    }));
    this.pickups = arena.pickups.map((p) => ({
      id: p.id,
      kind: p.kind,
      weaponType: p.weaponType,
      x: p.x,
      y: p.y ?? 0,
      z: p.z,
      active: true,
      respawnTimer: 0,
    }));

    const pSpec = VEHICLES[this.opts.vehicleId];
    const sp0 = arena.spawnPoints[0];
    // Rule 6: Start unarmed and search for weapons in arena
    const player: LocalCombatant = {
      id: this.opts.localPlayerId,
      name: this.opts.student.namaLengkap,
      nomorAbsen: this.opts.student.nomorAbsen,
      vehicleId: this.opts.vehicleId,
      isAi: false,
      x: sp0.x,
      y: getArenaTerrainHeight(this.opts.arenaId, sp0.x, sp0.z),
      z: sp0.z,
      rotY: sp0.rotY,
      vx: 0,
      vz: 0,
      speed: 0,
      hp: pSpec.physics.maxHp,
      maxHp: pSpec.physics.maxHp,
      armor: pSpec.physics.maxArmor,
      maxArmor: pSpec.physics.maxArmor,
      nitro: 100,
      equippedWeapon: null,
      weaponAmmo: 0,
      missileWeapon: null,
      missileAmmo: 0,
      fireCooldown: 0,
      fireMaxCooldown: 0,
      missileCooldown: 0,
      missileMaxCooldown: 0,
      specialWeapon: null,
      specialCharges: 0,
      specialCharge: 0,
      shieldTimer: 0,
      alive: true,
      eliminations: 0,
      hitFlash: 0,
      specialCooldown: 0,
      specialMaxCooldown: pSpec.special.cooldown,
      specialActivationTimer: 0,
      survivedSec: 0,
      placement: 0,
    };
    this.combatants.push(player);
    this.ensureVehicleRig(player);

    if (this.opts.mode === 'exploration' && this.explorationAi === 'none') {
      return;
    }

    const isExploration = this.opts.mode === 'exploration';
    const botVehicles: VehicleId[] = [
      'kijang_tempur',
      'angkot_thunder',
      'pikap_garuda',
      'jeep_rimba',
      'sedan_pantura',
      'truk_badai',
    ];
    const botNames = isExploration
      ? ['Bima Wisata', 'Garuda Wisata', 'Srikandi Wisata', 'Arjuna Wisata']
      : ['Bima AI', 'Garuda AI', 'Srikandi AI', 'Gatot AI', 'Arjuna AI', 'Pandawa AI'];
    const startOffset = Math.floor(Math.random() * botVehicles.length);
    const botCount = isExploration ? 4 : 5;

    for (let i = 0; i < botCount; i++) {
      const sp = arena.spawnPoints[(i + 1) % arena.spawnPoints.length];
      const vId = botVehicles[(i + startOffset) % botVehicles.length];
      const spec = VEHICLES[vId];
      const bot: LocalCombatant = {
        id: `ai_${i + 1}`,
        name: botNames[i],
        nomorAbsen: isExploration ? `TUR-${i + 1}` : `AI-${i + 1}`,
        vehicleId: vId,
        isAi: true,
        x: sp.x,
        y: getArenaTerrainHeight(this.opts.arenaId, sp.x, sp.z),
        z: sp.z,
        rotY: sp.rotY,
        vx: 0,
        vz: 0,
        speed: 0,
        hp: spec.physics.maxHp,
        maxHp: spec.physics.maxHp,
        armor: spec.physics.maxArmor,
        maxArmor: spec.physics.maxArmor,
        nitro: 100,
        equippedWeapon: null,
        weaponAmmo: 0,
        missileWeapon: null,
        missileAmmo: 0,
        fireCooldown: 2.0 + i * 0.65,
        fireMaxCooldown: 0,
        missileCooldown: 3.0 + i * 0.85,
        missileMaxCooldown: 0,
        specialWeapon: null,
        specialCharges: 0,
        specialCharge: 0,
        shieldTimer: 0,
        alive: true,
        eliminations: 0,
        hitFlash: 0,
        specialCooldown: 0,
        specialMaxCooldown: spec.special.cooldown,
        specialActivationTimer: 0,
        survivedSec: 0,
        placement: 0,
        aiMem: createBotMemory(sp.x, sp.z, i),
      };
      this.combatants.push(bot);
      this.ensureVehicleRig(bot);
    }
  }

  private ensureVehicleRig(c: CombatantSnapshot): VehicleVisualRig {
    let rig = this.vehicleRigs.get(c.id);
    if (!rig) {
      rig = buildVehicleModel(c.vehicleId, this.contactShadowTex, { enableLod: true });
      rig.root.rotation.order = 'YXZ';
      rig.root.position.set(c.x, c.y, c.z);
      rig.root.rotation.y = c.rotY;
      this.scene.add(rig.root);
      this.vehicleRigs.set(c.id, rig);
    }
    return rig;
  }

  public setTouchInput(partial: Partial<CombatInput>): void {
    Object.assign(this.touchInput, partial);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setSteerSensitivity(sensitivity: number): void {
    this.steerSensitivity = Math.max(0.6, Math.min(1.4, sensitivity));
  }

  public getSteerSensitivity(): number {
    return this.steerSensitivity;
  }

  public setCameraMode(mode: CameraAngleMode): void {
    this.cameraMode = mode;
    this.opts.onCameraModeChange?.(mode);
  }

  public cycleCameraMode(): void {
    const order: CameraAngleMode[] = ['chase', 'far', 'hood', 'side', 'top'];
    const idx = order.indexOf(this.cameraMode);
    const next = order[(idx + 1) % order.length];
    this.setCameraMode(next);
  }

  public applyServerState(state: MatchStatePayload): void {
    if (this.opts.mode !== 'multiplayer_ffa' || this.finished) return;
    this.elapsedSec = state.elapsedSec;
    this.syncCombatantsFromServer(state.combatants);

    // Sync barrels, destructibles & pickups visibility
    for (const b of state.barrels) {
      const mesh = this.barrelMeshes.get(b.id);
      if (mesh) mesh.visible = b.intact;
    }
    for (const d of state.destructibles || []) {
      const mesh = this.destructibleMeshes.get(d.id);
      if (mesh) mesh.visible = d.intact;
      if (!d.intact) this.destroyedIds.add(d.id);
    }
    for (const p of state.pickups) {
      const mesh = this.pickupMeshes.get(p.id);
      if (mesh) mesh.visible = p.active;
    }

    // Sync projectile meshes
    const activeIds = new Set<string>();
    for (const p of state.projectiles) {
      activeIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        mesh = this.createProjectileMesh(p.kind);
        this.projectileMeshes.set(p.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = p.rotY;
    }
    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // Sync land mine meshes
    const activeMineIds = new Set<string>();
    for (const m of state.mines || []) {
      activeMineIds.add(m.id);
      let mesh = this.mineMeshes.get(m.id);
      if (!mesh) {
        mesh = createLandMineTrapMesh();
        mesh.position.set(m.x, m.y, m.z);
        this.mineMeshes.set(m.id, mesh);
        this.scene.add(mesh);
      }
    }
    for (const [id, mesh] of this.mineMeshes.entries()) {
      if (!activeMineIds.has(id)) {
        this.scene.remove(mesh);
        this.mineMeshes.delete(id);
      }
    }

    // Process combat events for VFX/Audio
    for (const ev of state.events || []) {
      const kind = String(ev.kind || '');
      if (kind === 'fire' && ev.actorId === this.opts.localPlayerId) {
        const w = (ev.weapon as WeaponType) || 'machine_gun';
        audioEngine.playFire(w);
      } else if (kind === 'special' && ev.actorId === this.opts.localPlayerId) {
        audioEngine.playSpecial((ev.special as SpecialWeaponType) || VEHICLES[this.opts.vehicleId].special.type);
      } else if (kind === 'explosion') {
        const x = Number(ev.x) || 0;
        const y = Number(ev.y) || 1;
        const z = Number(ev.z) || 0;
        const r = Number(ev.radius) || 10;
        this.particles.spawnExplosion(x, y, z, r);
        audioEngine.playExplosion(true);
        this.triggerCameraShake(0.85, x, z);
      } else if (kind === 'impact') {
        const col = String(ev.projectileKind || '') === 'energy_bolt' ? 0x22d3ee : 0xfacc15;
        this.particles.spawnBurst(Number(ev.x) || 0, Number(ev.y) || 1, Number(ev.z) || 0, col, 6, 11, 0.28, 0.72);
      } else if (kind === 'pickup' && ev.actorId === this.opts.localPlayerId) {
        audioEngine.playPickup();
        const pkKind = String(ev.pickupKind || 'weapon') as 'weapon' | 'special' | 'repair' | 'nitro';
        const wType = ev.weaponType as WeaponType | undefined;
        this.notifyLocalPickup(pkKind, wType);
      } else if (kind === 'shatter') {
        const x = Number(ev.x) || 0;
        const z = Number(ev.z) || 0;
        this.particles.spawnBurst(x, 1.1, z, 0xb45309, 10, 14, 0.45, 0.9);
        audioEngine.playExplosion(false);
        this.triggerCameraShake(0.35, x, z);
      } else if (kind === 'kill') {
        const killerName = String(ev.killerName || 'Arena');
        const victimName = String(ev.victimName || 'Lawan');
        this.pushKillFeed(`${killerName} mengeliminasi ${victimName}`, ev.killerId === this.opts.localPlayerId);
        this.particles.spawnExplosion(Number(ev.x) || 0, 1.2, Number(ev.z) || 0, 12);
        audioEngine.playExplosion(true);
        this.hitstopTimer = 0.045;
      }
    }
  }

  private notifyLocalPickup(
    kind: 'weapon' | 'special' | 'repair' | 'nitro',
    weaponType?: WeaponType
  ): void {
    const spec = VEHICLES[this.opts.vehicleId] || VEHICLES.kijang_tempur;
    if (kind === 'weapon' && weaponType && WEAPON_PICKUP_CATALOG[weaponType]) {
      const cat = WEAPON_PICKUP_CATALOG[weaponType];
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'weapon',
        weaponType,
        title: `SENJATA DIPEROLEH: ${cat.name}`,
        subtitle: `${cat.shortDesc} · +${cat.ammo} Amunisi`,
        expiresAt: Date.now() + 3400,
      };
    } else if (kind === 'special') {
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'special',
        title: 'PALUHOMBO SPECIAL CRATE!',
        subtitle: `Kemampuan Spesial Aktif: ${spec.special.name}`,
        expiresAt: Date.now() + 4000,
      };
    } else if (kind === 'repair') {
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'repair',
        title: 'PERBAIKAN DARURAT',
        subtitle: '+250 HP & +100 Armor dipulihkan',
        expiresAt: Date.now() + 2600,
      };
    } else if (kind === 'nitro') {
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'nitro',
        title: 'TANGKI NITRO PENUH',
        subtitle: 'Dorongan turbo 100% siap digunakan',
        expiresAt: Date.now() + 2600,
      };
    }
  }

  private syncCombatantsFromServer(serverList: CombatantSnapshot[]): void {
    for (const s of serverList) {
      this.ensureVehicleRig(s);
      const existing = this.combatants.find((c) => c.id === s.id);
      if (existing) {
        Object.assign(existing, s);
      } else {
        this.combatants.push({
          ...s,
          fireCooldown: s.fireCooldown ?? 0,
          fireMaxCooldown: s.fireMaxCooldown ?? 0,
          missileCooldown: s.missileCooldown ?? 0,
          missileMaxCooldown: s.missileMaxCooldown ?? 0,
          specialCooldown: s.specialCooldown ?? 0,
          survivedSec: 0,
          placement: 0,
        });
      }
    }
  }

  private createProjectileMesh(kind: string): THREE.Mesh {
    if (kind === 'super_missile') {
      const m = new THREE.Mesh(this.projSuperMissileGeo, this.projSuperMissileMat);
      m.rotation.x = Math.PI / 2;
      return m;
    }
    if (kind === 'missile') {
      const m = new THREE.Mesh(this.projMissileGeo, this.projMissileMat);
      m.rotation.x = Math.PI / 2;
      return m;
    }
    if (kind === 'energy_bolt') {
      return new THREE.Mesh(this.projEnergyGeo, this.projEnergyMat);
    }
    if (kind === 'barrage') {
      const m = new THREE.Mesh(this.projBarrageGeo, this.projBarrageMat);
      m.rotation.x = Math.PI / 2;
      return m;
    }
    if (kind === 'sonic') {
      return new THREE.Mesh(this.projSonicGeo, this.projSonicMat);
    }
    if (kind === 'storm_shell') {
      return new THREE.Mesh(this.projStormGeo, this.projStormMat);
    }
    if (kind === 'rocket') {
      const m = new THREE.Mesh(this.projRocketGeo, this.projRocketMat);
      m.rotation.x = Math.PI / 2;
      return m;
    }
    return new THREE.Mesh(this.projBulletGeo, this.projBulletMat);
  }

  private handleResize = (): void => {
    const w = this.opts.container.clientWidth || window.innerWidth;
    const h = this.opts.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (e.code === 'KeyV' && !e.repeat) {
      this.cycleCameraMode();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.touchInput = {
      throttle: 0,
      steer: 0,
      firePrimary: false,
      fireMissile: false,
      fireSpecial: false,
      nitro: false,
      handbrake: false,
    };
  };

  private gatherCombinedInput(): CombatInput {
    let throttle = this.touchInput.throttle;
    let steer = this.touchInput.steer;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
    else if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle = -1;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

    return {
      throttle: Math.max(-1, Math.min(1, throttle)),
      steer: Math.max(-1, Math.min(1, steer)),
      firePrimary: this.touchInput.firePrimary || this.keys.has('Space') || this.keys.has('KeyJ'),
      fireMissile: this.touchInput.fireMissile || this.keys.has('KeyQ') || this.keys.has('KeyU'),
      fireSpecial:
        this.touchInput.fireSpecial ||
        this.keys.has('KeyE') ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('KeyK'),
      nitro: this.touchInput.nitro || this.keys.has('KeyF') || this.keys.has('ControlLeft'),
      handbrake: this.touchInput.handbrake || this.keys.has('KeyC'),
    };
  }

  private tick = (): void => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);

    if (this.isMobile && !this.isSoftwareGl && !this.perfReducedDpr && !this.paused && !this.finished) {
      this.perfFrameAccum += rawDt;
      this.perfFrameCount += 1;
      if (this.perfFrameCount >= 45) {
        const avgDt = this.perfFrameAccum / this.perfFrameCount;
        if (avgDt > 0.038) {
          this.renderer.setPixelRatio(1);
          this.perfReducedDpr = true;
        }
        this.perfFrameAccum = 0;
        this.perfFrameCount = 0;
      }
    }

    if (!this.paused && !this.finished) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.input = this.gatherCombinedInput();

        if (this.opts.mode === 'solo_ai' || this.opts.mode === 'exploration') {
          this.stepSoloSimulation(dt);
        } else {
          this.mpInputThrottle += dt;
          if (this.mpInputThrottle >= 0.033) {
            this.mpInputThrottle = 0;
            this.opts.onSendMultiplayerInput?.(this.input);
          }
        }
      }

      this.updateVisuals(dt);
      this.particles.update(dt);
      this.updateCamera(dt);

      this.hudThrottle += dt;
      if (this.hudThrottle >= 0.08) {
        this.hudThrottle = 0;
        this.emitHud();
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      afterDraw(this.renderer, this.tick, (id) => {
        this.frameId = id;
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepSoloSimulation(dt: number): void {
    this.elapsedSec += dt;
    const arena = ARENAS[this.opts.arenaId];
    const isExploration = this.opts.mode === 'exploration';

    if (isExploration && this.explorePickupCooldowns.size > 0) {
      for (const [pkId, rem] of this.explorePickupCooldowns.entries()) {
        if (rem - dt <= 0) this.explorePickupCooldowns.delete(pkId);
        else this.explorePickupCooldowns.set(pkId, rem - dt);
      }
    }

    for (const c of this.combatants) {
      if (!c.alive) continue;
      c.survivedSec = this.elapsedSec;
      c.hitFlash = Math.max(0, c.hitFlash - dt * 4);
      c.fireCooldown = Math.max(0, c.fireCooldown - dt);
      c.missileCooldown = Math.max(0, c.missileCooldown - dt);
      c.specialCooldown = Math.max(0, c.specialCooldown - dt);
      c.specialActivationTimer = Math.max(0, c.specialActivationTimer - dt);
      c.shieldTimer = Math.max(0, c.shieldTimer - dt);
      c.specialCharge = c.specialCharges > 0 ? 1 : 0;

      const spec = VEHICLES[c.vehicleId];
      const inp = c.isAi
        ? isExploration
          ? computePassiveRoamInput(
              c,
              c.aiMem!,
              arena,
              this.pickups,
              dt,
              this.destroyedIds
            )
          : computeSmartBotInput(
              c,
              c.aiMem!,
              this.combatants,
              arena,
              this.pickups,
              this.projectiles,
              dt,
              this.destroyedIds,
              this.aiDifficulty
            )
        : this.input;

      const usingNitro = inp.nitro && c.nitro > 4 && inp.throttle > 0.1;
      if (usingNitro) c.nitro = Math.max(0, c.nitro - 35 * dt);
      else c.nitro = Math.min(100, c.nitro + (isExploration ? 28 : 12) * dt);

      const hasTerrain = arenaHasTerrain(arena.id);
      const surf = getArenaSurfaceProfile(arena.id, c.x, c.z, c.y);
      const offroadFactor =
        c.vehicleId === 'jeep_rimba'
          ? 0.42
          : c.vehicleId === 'pikap_garuda'
          ? 0.55
          : c.vehicleId === 'truk_badai'
          ? 0.65
          : 1.0;
      const surfaceSpeedMult = 1 - (1 - surf.speedMult) * offroadFactor;
      const surfaceAccelMult = 1 - (1 - surf.accelMult) * offroadFactor;
      const slope = hasTerrain ? getArenaForwardSlope(arena.id, c.x, c.z, c.rotY) : 0;
      const slopeBoostMult =
        slope > 0.03
          ? 1 - Math.min(0.22, slope * 1.15)
          : slope < -0.03
          ? 1 + Math.min(0.12, -slope * 0.55)
          : 1.0;

      const boostMult = (usingNitro ? 1.42 : c.shieldTimer > 0 ? 1.15 : 1.0) * slopeBoostMult;
      const fwdX = Math.sin(c.rotY);
      const fwdZ = Math.cos(c.rotY);
      const fwdSpeed = c.vx * fwdX + c.vz * fwdZ;
      const steerFactor = Math.min(1, Math.abs(fwdSpeed) / 4.5 + 0.52);
      const revSign = fwdSpeed < -1 ? -1 : 1;
      const turnBonus = inp.handbrake ? 1.28 : 1.0;
      let effectiveSteer = inp.steer;
      if (!c.isAi) {
        this.smoothedSteer = THREE.MathUtils.damp(this.smoothedSteer, inp.steer, 11, dt);
        effectiveSteer = Math.max(-1, Math.min(1, this.smoothedSteer * this.steerSensitivity));
      }
      c.rotY += effectiveSteer * spec.physics.turnRate * steerFactor * revSign * turnBonus * dt;

      const accelForce =
        inp.throttle >= 0
          ? inp.throttle * spec.physics.accel * boostMult * surfaceAccelMult
          : fwdSpeed > 2.5
          ? inp.throttle * spec.physics.reverseSpeed * 2.1 * surfaceAccelMult
          : inp.throttle * spec.physics.reverseSpeed * 1.4 * surfaceAccelMult;

      c.vx += Math.sin(c.rotY) * accelForce * dt;
      c.vz += Math.cos(c.rotY) * accelForce * dt;

      // Natural mountain gravity roll along uphill/downhill grades
      if (hasTerrain && Math.abs(slope) > 0.025) {
        c.vx -= Math.sin(c.rotY) * slope * 9.5 * dt;
        c.vz -= Math.cos(c.rotY) * slope * 9.5 * dt;
      }

      const rightX = Math.cos(c.rotY);
      const rightZ = -Math.sin(c.rotY);
      const vFwd = c.vx * Math.sin(c.rotY) + c.vz * Math.cos(c.rotY);
      const vLat = c.vx * rightX + c.vz * rightZ;
      const grip = (inp.handbrake ? 0.94 : spec.physics.driftFactor) * (1 - (1 - surf.gripMult) * 0.5);
      const dampedLat = vLat * Math.pow(grip, dt * 60);
      const dampedFwd = vFwd * Math.pow(0.985, dt * 60);

      c.vx = Math.sin(c.rotY) * dampedFwd + rightX * dampedLat;
      c.vz = Math.cos(c.rotY) * dampedFwd + rightZ * dampedLat;

      const maxSpd = spec.physics.maxSpeed * boostMult * surfaceSpeedMult;
      const spd = Math.hypot(c.vx, c.vz);
      if (spd > maxSpd) {
        c.vx = (c.vx / spd) * maxSpd;
        c.vz = (c.vz / spd) * maxSpd;
      }
      c.speed = Math.hypot(c.vx, c.vz);

      c.x += c.vx * dt;
      c.z += c.vz * dt;

      // Continuous mountain terrain + jump ramps + raised bridges / Jalan Layang decks
      let targetY = getArenaTerrainHeight(arena.id, c.x, c.z);
      for (const r of arena.ramps) {
        const dx = c.x - r.x;
        const dz = c.z - r.z;
        const cos = Math.cos(r.rotationY);
        const sin = Math.sin(r.rotationY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) < r.width * 0.5 && Math.abs(lz) < r.length * 0.5) {
          const t = (lz + r.length * 0.5) / r.length;
          const rampBase = getArenaTerrainHeight(arena.id, r.x, r.z);
          targetY = Math.max(targetY, rampBase + t * r.height);
        }
      }
      for (const br of arena.bridges || []) {
        if (
          (br.deckHeight <= 2.2 || c.y >= br.deckHeight - 2.2) &&
          Math.abs(c.x - br.x) < br.length * 0.52 &&
          Math.abs(c.z - br.z) < br.width * 0.5
        ) {
          targetY = Math.max(targetY, br.deckHeight);
        }
      }
      c.y = targetY > c.y ? targetY : Math.max(targetY, c.y - 14 * dt);

      // Terrain kick-up particles on rocky trails, mud stream, or dirt roads (particle-budget aware)
      const dustLimit = this.isMobile ? 28 : 55;
      if (
        hasTerrain &&
        c.speed > 7 &&
        surf.surface !== 'asphalt' &&
        this.particles.getActiveCount() < dustLimit &&
        Math.random() < 0.25
      ) {
        const pCol = surf.surface === 'mud_stream' ? 0x7dd3fc : 0x9c8260;
        this.particles.spawnBurst(
          c.x - Math.sin(c.rotY) * 2.1,
          c.y + 0.25,
          c.z - Math.cos(c.rotY) * 2.1,
          pCol,
          2,
          5.5,
          0.22,
          0.45
        );
      }

      // Shallow tropical river drag + splash when wading outside bridges
      if (
        arena.riverX !== undefined &&
        arena.riverWidth !== undefined &&
        c.y < 0.3 &&
        Math.abs(c.x - arena.riverX) < arena.riverWidth * 0.46
      ) {
        c.vx *= Math.pow(0.96, dt * 60);
        c.vz *= Math.pow(0.96, dt * 60);
        if (c.speed > 7 && this.particles.getActiveCount() < dustLimit && Math.random() < 0.22) {
          this.particles.spawnBurst(c.x, 0.2, c.z, 0x7dd3fc, 2, 5, 0.22, 0.45);
        }
      }

      // Perimeter clamp
      const distC = Math.hypot(c.x, c.z);
      const maxR = arena.radius - spec.physics.radius;
      if (distC > maxR) {
        const nx = c.x / distC;
        const nz = c.z / distC;
        c.x = nx * maxR;
        c.z = nz * maxR;
        const dot = c.vx * nx + c.vz * nz;
        if (dot > 0) {
          c.vx -= 1.4 * dot * nx;
          c.vz -= 1.4 * dot * nz;
        }
      }

      // Obstacles (terrain-base & height-aware so flyover/elevated drivers stay accurate)
      for (const obs of arena.obstacles) {
        if (obs.destructible && this.destroyedIds.has(obs.id)) continue;
        const obsBaseY = getArenaTerrainHeight(arena.id, obs.x, obs.z);
        if (c.y >= obsBaseY + obs.height - 0.3 || c.y + 2.2 < obsBaseY) continue;
        const rot = obs.rotationY || 0;
        const dx = c.x - obs.x;
        const dz = c.z - obs.z;
        const cos = Math.cos(-rot);
        const sin = Math.sin(-rot);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const halfW = obs.width * 0.5 + spec.physics.radius;
        const halfD = obs.depth * 0.5 + spec.physics.radius;
        if (Math.abs(lx) < halfW && Math.abs(lz) < halfD) {
          if (obs.destructible && c.speed > 8.5) {
            this.damageDestructible(obs.id, 999, obs.x, obs.z);
            c.vx *= 0.85;
            c.vz *= 0.85;
            continue;
          }
          const penX = halfW - Math.abs(lx);
          const penZ = halfD - Math.abs(lz);
          let px = 0;
          let pz = 0;
          if (penX < penZ) px = lx >= 0 ? penX : -penX;
          else pz = lz >= 0 ? penZ : -penZ;
          const ic = Math.cos(rot);
          const is = Math.sin(rot);
          c.x += px * ic - pz * is;
          c.z += px * is + pz * ic;
          c.vx *= 0.65;
          c.vz *= 0.65;
        }
      }

      // Fire Primary Weapon (disabled in Exploration Mode)
      if (!isExploration && inp.firePrimary && c.equippedWeapon && c.weaponAmmo > 0 && c.fireCooldown <= 0) {
        const activeWeapon = c.equippedWeapon;
        const wCat = WEAPON_PICKUP_CATALOG[activeWeapon];
        const primaryCd = c.isAi
          ? this.aiDifficulty === 'easy'
            ? 5.0 + Math.random() * 1.4
            : this.aiDifficulty === 'normal'
            ? 4.2 + Math.random() * 1.3
            : 3.8 + Math.random() * 1.0
          : wCat.cooldown;
        c.fireCooldown = primaryCd;
        c.fireMaxCooldown = primaryCd;
        c.weaponAmmo = Math.max(0, c.weaponAmmo - 1);
        if (c.weaponAmmo === 0) {
          c.equippedWeapon = null;
        }
        this.executeWeaponShot(c, activeWeapon, arena);
      }

      // Fire Missile / Rocket (disabled in Exploration Mode)
      const wantsMissile = Boolean(inp.fireMissile) || (inp.firePrimary && !c.equippedWeapon);
      if (!isExploration && wantsMissile && c.missileWeapon && (c.missileAmmo ?? 0) > 0 && c.missileCooldown <= 0) {
        const activeMissile = c.missileWeapon;
        const mCat = WEAPON_PICKUP_CATALOG[activeMissile];
        const missileCd = c.isAi
          ? this.aiDifficulty === 'easy'
            ? 10.0 + Math.random() * 3.0
            : this.aiDifficulty === 'normal'
            ? 8.5 + Math.random() * 2.5
            : 7.5 + Math.random() * 2.0
          : mCat.cooldown;
        c.missileCooldown = missileCd;
        c.missileMaxCooldown = missileCd;
        c.missileAmmo = Math.max(0, (c.missileAmmo ?? 0) - 1);
        if (c.missileAmmo === 0) {
          c.missileWeapon = null;
        }
        this.executeWeaponShot(c, activeMissile, arena);
      }

      // Fire Special (disabled in Exploration Mode)
      if (!isExploration && inp.fireSpecial && c.specialWeapon && c.specialCharges > 0 && c.specialCooldown <= 0) {
        const spType = c.specialWeapon;
        c.specialCharges = Math.max(0, c.specialCharges - 1);
        c.specialCharge = c.specialCharges > 0 ? 1 : 0;
        if (c.specialCharges === 0) {
          c.specialWeapon = null;
        }
        const specialCd = c.isAi
          ? this.aiDifficulty === 'easy'
            ? 20 + Math.random() * 6
            : this.aiDifficulty === 'normal'
            ? 17 + Math.random() * 5
            : 15 + Math.random() * 4
          : spec.special.cooldown;
        c.specialCooldown = specialCd;
        c.specialMaxCooldown = specialCd;
        c.specialActivationTimer = 0.85;
        const aiSpecialJitter = c.isAi
          ? (Math.random() - 0.5) * (this.aiDifficulty === 'easy' ? 0.5 : this.aiDifficulty === 'normal' ? 0.24 : 0.08)
          : 0;
        const specialAngle = c.rotY + aiSpecialJitter;
        if (c.id === this.opts.localPlayerId) {
          audioEngine.playSpecial(spType);
        }
        if (spType === 'super_missile') {
          this.spawnLocalProjectile({
            id: `${c.id}_sm_${Date.now()}`,
            ownerId: c.id,
            kind: 'super_missile',
            x: c.x + Math.sin(c.rotY) * 2.8,
            y: c.y + 1.5,
            z: c.z + Math.cos(c.rotY) * 2.8,
            vx: Math.sin(specialAngle) * 84,
            vy: 0,
            vz: Math.cos(specialAngle) * 84,
            rotY: specialAngle,
            damage: spec.special.damage,
            radius: 1.2,
            ttl: 2.0,
          });
        } else if (spType === 'thunder_blast') {
          this.particles.spawnExplosion(c.x, c.y + 1, c.z, 15);
          this.particles.spawnBurst(c.x, c.y + 1.1, c.z, 0x38bdf8, 16, 22, 0.45, 1.0);
          audioEngine.playExplosion(true);
          this.triggerCameraShake(0.95, c.x, c.z);
          for (const other of this.combatants) {
            if (!other.alive || other.id === c.id) continue;
            const d = Math.hypot(other.x - c.x, other.z - c.z);
            if (d < 16 && !hasCoverBetween(c.x, c.y + 1.4, c.z, other.x, other.y + 1.2, other.z, arena, this.destroyedIds)) {
              const dmg = spec.special.damage * (1 - d / 17);
              const nx = (other.x - c.x) / Math.max(0.1, d);
              const nz = (other.z - c.z) / Math.max(0.1, d);
              other.vx += nx * 28;
              other.vz += nz * 28;
              this.applyLocalDamage(other, dmg, c.id);
            }
          }
        } else if (spType === 'garuda_barrage') {
          for (let k = -2; k <= 2; k++) {
            const angle = specialAngle + k * 0.14;
            this.spawnLocalProjectile({
              id: `${c.id}_gb_${Date.now()}_${k}`,
              ownerId: c.id,
              kind: 'barrage',
              x: c.x + Math.sin(angle) * 2.5,
              y: c.y + 1.4,
              z: c.z + Math.cos(angle) * 2.5,
              vx: Math.sin(angle) * 78,
              vy: 0,
              vz: Math.cos(angle) * 78,
              rotY: angle,
              damage: spec.special.damage,
              radius: 0.95,
              ttl: 1.5,
            });
          }
        } else if (spType === 'earthquake_attack') {
          this.particles.spawnExplosion(c.x, c.y + 0.8, c.z, 17);
          this.particles.spawnBurst(c.x, c.y + 0.6, c.z, 0xd97706, 18, 18, 0.5, 1.1);
          audioEngine.playExplosion(true);
          this.triggerCameraShake(1.15, c.x, c.z);
          for (const other of this.combatants) {
            if (!other.alive || other.id === c.id) continue;
            const d = Math.hypot(other.x - c.x, other.z - c.z);
            if (d < 18 && !hasCoverBetween(c.x, c.y + 1.4, c.z, other.x, other.y + 1.2, other.z, arena, this.destroyedIds)) {
              const dmg = spec.special.damage * (1 - d / 19);
              const nx = (other.x - c.x) / Math.max(0.1, d);
              const nz = (other.z - c.z) / Math.max(0.1, d);
              other.y += 2.2;
              other.vx += nx * 26;
              other.vz += nz * 26;
              this.applyLocalDamage(other, dmg, c.id);
            }
          }
        } else if (spType === 'sonic_blast') {
          c.vx += Math.sin(c.rotY) * 20;
          c.vz += Math.cos(c.rotY) * 20;
          this.particles.spawnBurst(c.x, c.y + 1, c.z, 0x38bdf8, 10, 14, 0.35, 0.85);
          this.spawnLocalProjectile({
            id: `${c.id}_sb_${Date.now()}`,
            ownerId: c.id,
            kind: 'sonic',
            x: c.x + Math.sin(c.rotY) * 2.6,
            y: c.y + 1.3,
            z: c.z + Math.cos(c.rotY) * 2.6,
            vx: Math.sin(specialAngle) * 96,
            vy: 0,
            vz: Math.cos(specialAngle) * 96,
            rotY: specialAngle,
            damage: spec.special.damage,
            radius: 1.5,
            ttl: 1.3,
          });
        } else if (spType === 'storm_cannon') {
          this.spawnLocalProjectile({
            id: `${c.id}_sc_${Date.now()}`,
            ownerId: c.id,
            kind: 'storm_shell',
            x: c.x + Math.sin(c.rotY) * 3.1,
            y: c.y + 1.65,
            z: c.z + Math.cos(c.rotY) * 3.1,
            vx: Math.sin(specialAngle) * 68,
            vy: 0,
            vz: Math.cos(specialAngle) * 68,
            rotY: specialAngle,
            damage: spec.special.damage,
            radius: 1.45,
            ttl: 2.1,
          });
        }
      }
    }

    // Ramming collisions (only on same vertical level)
    for (let i = 0; i < this.combatants.length; i++) {
      for (let j = i + 1; j < this.combatants.length; j++) {
        const a = this.combatants[i];
        const b = this.combatants[j];
        if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 2.8) continue;
        const specA = VEHICLES[a.vehicleId];
        const specB = VEHICLES[b.vehicleId];
        const minDist = specA.physics.radius + specB.physics.radius;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;
          a.x -= nx * overlap * 0.5;
          a.z -= nz * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.z += nz * overlap * 0.5;

          const relVx = a.vx - b.vx;
          const relVz = a.vz - b.vz;
          const impact = relVx * nx + relVz * nz;
          if (impact > 3.2) {
            a.vx -= nx * impact * 0.55;
            a.vz -= nz * impact * 0.55;
            b.vx += nx * impact * 0.55;
            b.vz += nz * impact * 0.55;
            if (!isExploration) {
              const isHeavy = impact >= 14;
              const minBound = isHeavy ? 20 : 5;
              const maxBound = isHeavy ? 40 : 15;
              const baseColDmg = isHeavy
                ? Math.min(40, 20 + ((impact - 14) / 22) * 20)
                : 5 + ((impact - 3.2) / 10.8) * 10;
              const massRatioAB = Math.max(0.78, Math.min(1.25, specA.physics.mass / specB.physics.mass));
              const massRatioBA = Math.max(0.78, Math.min(1.25, specB.physics.mass / specA.physics.mass));
              const dmgB = Math.max(
                minBound,
                Math.min(maxBound, baseColDmg * massRatioAB * (a.shieldTimer > 0 ? 1.35 : 1))
              );
              const dmgA = Math.max(
                minBound,
                Math.min(maxBound, baseColDmg * massRatioBA * (b.shieldTimer > 0 ? 1.35 : 1))
              );
              this.applyLocalDamage(b, dmgB, a.id);
              this.applyLocalDamage(a, dmgA, b.id);
              this.particles.spawnBurst((a.x + b.x) / 2, a.y + 1.1, (a.z + b.z) / 2, 0xfbbf24, 6, 12, 0.25, 0.7);
              this.triggerCameraShake(isHeavy ? 0.65 : 0.35, (a.x + b.x) / 2, (a.z + b.z) / 2);
            }
          }
        }
      }
    }

    // Explosive Barrels (intact & non-explosive during Exploration Mode)
    if (!isExploration) {
      for (const barrel of this.barrels) {
        const mesh = this.barrelMeshes.get(barrel.id);
        if (!barrel.intact) {
          barrel.respawnTimer -= dt;
          if (barrel.respawnTimer <= 0) barrel.intact = true;
          if (mesh) mesh.visible = barrel.intact;
          continue;
        }
        if (mesh) mesh.visible = true;
        const bY = getArenaTerrainHeight(arena.id, barrel.x, barrel.z);
        for (const c of this.combatants) {
          if (
            c.alive &&
            Math.abs(c.y - bY) < 2.8 &&
            Math.hypot(c.x - barrel.x, c.z - barrel.z) < VEHICLES[c.vehicleId].physics.radius + 1.1
          ) {
            this.detonateLocalBarrel(barrel, c.id);
            break;
          }
        }
      }
    }

    // Pickups (Battle consumes & respawns; Exploration keeps locations always visible & shows discovery info)
    for (const pk of this.pickups) {
      const mesh = this.pickupMeshes.get(pk.id);
      if (isExploration) {
        pk.active = true;
        if (mesh) mesh.visible = true;
        const pkY = pk.y ?? 0;
        const player = this.combatants.find((c) => c.id === this.opts.localPlayerId && c.alive);
        if (
          player &&
          Math.abs(player.y - pkY) < 3.2 &&
          Math.hypot(player.x - pk.x, player.z - pk.z) < VEHICLES[player.vehicleId].physics.radius + 1.8 &&
          !this.explorePickupCooldowns.has(pk.id)
        ) {
          this.explorePickupCooldowns.set(pk.id, 3.5);
          player.nitro = 100;
          audioEngine.playPickup();
          if (pk.kind === 'special') {
            this.particles.spawnBurst(pk.x, pkY + 1.5, pk.z, 0x22c55e, 10, 12, 0.45, 0.8);
          }
          this.notifyExplorePickup(pk.kind, pk.weaponType);
        }
        continue;
      }

      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) pk.active = true;
        if (mesh) mesh.visible = pk.active;
        continue;
      }
      if (mesh) {
        mesh.visible = true;
      }
      const pkY = pk.y ?? 0;
      for (const c of this.combatants) {
        if (
          c.alive &&
          Math.abs(c.y - pkY) < 3.2 &&
          Math.hypot(c.x - pk.x, c.z - pk.z) < VEHICLES[c.vehicleId].physics.radius + 1.7
        ) {
          pk.active = false;
          pk.respawnTimer =
            pk.kind === 'special'
              ? 45 + Math.random() * 30
              : pk.kind === 'weapon'
              ? 15 + Math.random() * 10
              : 18 + Math.random() * 6;
          let acquiredWeapon: WeaponType | undefined;
          if (pk.kind === 'weapon') {
            const wType =
              pk.weaponType || WEAPON_KEYS[Math.floor(Math.random() * WEAPON_KEYS.length)];
            acquiredWeapon = wType;
            if (wType === 'missile' || wType === 'rocket_launcher') {
              c.missileWeapon = wType;
              c.missileAmmo = WEAPON_PICKUP_CATALOG[wType].ammo;
              c.missileMaxCooldown = WEAPON_PICKUP_CATALOG[wType].cooldown;
            } else {
              c.equippedWeapon = wType;
              c.weaponAmmo = WEAPON_PICKUP_CATALOG[wType].ammo;
              c.fireMaxCooldown = WEAPON_PICKUP_CATALOG[wType].cooldown;
            }
          } else if (pk.kind === 'special') {
            c.specialWeapon = VEHICLES[c.vehicleId].special.type;
            c.specialCharges = Math.min(2, c.specialCharges + 1);
            c.specialCharge = 1;
            c.specialMaxCooldown = VEHICLES[c.vehicleId].special.cooldown;
            this.particles.spawnBurst(pk.x, pkY + 1.5, pk.z, 0x22c55e, 14, 15, 0.55, 0.95);
          } else if (pk.kind === 'repair') {
            c.hp = Math.min(c.maxHp, c.hp + 250);
            c.armor = Math.min(c.maxArmor, c.armor + 100);
          } else if (pk.kind === 'nitro') {
            c.nitro = 100;
          }
          if (c.id === this.opts.localPlayerId) {
            audioEngine.playPickup();
            this.notifyLocalPickup(pk.kind, acquiredWeapon);
          }
          break;
        }
      }
    }

    // Active Land Mines (Jebakan Ranjau 3D - height-aware)
    const keptMines: LandMineSnapshot[] = [];
    for (const mine of this.mines) {
      mine.ttl -= dt;
      mine.armTimer = Math.max(0, mine.armTimer - dt);
      if (mine.ttl <= 0) {
        this.removeMineMesh(mine.id);
        continue;
      }
      let triggered = false;
      if (mine.armTimer <= 0) {
        for (const c of this.combatants) {
          if (!c.alive || c.id === mine.ownerId || Math.abs(c.y - mine.y) > 2.6) continue;
          const triggerRad = VEHICLES[c.vehicleId].physics.radius + 1.35;
          if (Math.hypot(c.x - mine.x, c.z - mine.z) < triggerRad) {
            triggered = true;
            break;
          }
        }
      }
      if (triggered) {
        this.particles.spawnExplosion(mine.x, mine.y + 0.7, mine.z, 12);
        audioEngine.playExplosion(true);
        this.triggerCameraShake(0.95, mine.x, mine.z);
        for (const c of this.combatants) {
          if (!c.alive || Math.abs(c.y - mine.y) > 3.5) continue;
          const d = Math.hypot(c.x - mine.x, c.z - mine.z);
          if (d < 9.5 && !hasCoverBetween(mine.x, mine.y + 0.8, mine.z, c.x, c.y + 1.2, c.z, arena, this.destroyedIds)) {
            const nx = (c.x - mine.x) / Math.max(0.1, d);
            const nz = (c.z - mine.z) / Math.max(0.1, d);
            c.vx += nx * 20;
            c.vz += nz * 20;
            this.applyLocalDamage(c, 58 * (1 - d / 10.5), mine.ownerId);
          }
        }
        this.removeMineMesh(mine.id);
      } else {
        keptMines.push(mine);
      }
    }
    this.mines = keptMines;

    // Projectiles (buildings break missile lock when ducking around corners)
    const kept: LocalProjectile[] = [];
    for (const p of this.projectiles) {
      p.ttl -= dt;
      if (p.ttl <= 0) {
        this.removeProjectileMesh(p.id);
        continue;
      }

      // Guided missile homing steering (requires unobstructed sightline past cover objects)
      if (p.kind === 'missile') {
        const curSpd = Math.hypot(p.vx, p.vz);
        let bestTarget: LocalCombatant | null = null;
        let bestDist = 52;
        for (const c of this.combatants) {
          if (!c.alive || c.id === p.ownerId) continue;
          const dx = c.x - p.x;
          const dz = c.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d < bestDist && d > 1) {
            const dot = (dx * p.vx + dz * p.vz) / (d * Math.max(1, curSpd));
            if (dot > 0.35 && this.hasMissileLineOfSight(p.x, p.y, p.z, c.x, c.y, c.z, arena)) {
              bestDist = d;
              bestTarget = c;
            }
          }
        }
        if (bestTarget && curSpd > 1) {
          const desiredRot = Math.atan2(bestTarget.x - p.x, bestTarget.z - p.z);
          let diff = desiredRot - p.rotY;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const owner = this.combatants.find((x) => x.id === p.ownerId);
          const turnRate = owner?.isAi
            ? this.aiDifficulty === 'easy'
              ? 0.85
              : this.aiDifficulty === 'normal'
              ? 1.45
              : 2.05
            : 2.2;
          p.rotY += Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
          p.vx = Math.sin(p.rotY) * curSpd;
          p.vz = Math.cos(p.rotY) * curSpd;
          const dy = bestTarget.y + 1.25 - p.y;
          p.vy = Math.max(-18, Math.min(18, dy * 2.5));
        }
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const terrainH = getArenaTerrainHeight(arena.id, p.x, p.z);
      const nextY = p.y + p.vy * dt;
      let hit = Math.hypot(p.x, p.z) > arena.radius;
      if (!hit && nextY < terrainH - 0.15) {
        hit = true;
        p.y = terrainH + 0.15;
        this.particles.spawnBurst(p.x, p.y, p.z, 0x9c8260, 4, 8, 0.22, 0.5);
      } else {
        p.y = Math.max(terrainH + 0.55, nextY);
      }

      if (!hit) {
        for (const obs of arena.obstacles) {
          if (obs.destructible && this.destroyedIds.has(obs.id)) continue;
          const obsBaseY = getArenaTerrainHeight(arena.id, obs.x, obs.z);
          const rot = obs.rotationY || 0;
          const dx = p.x - obs.x;
          const dz = p.z - obs.z;
          const cos = Math.cos(-rot);
          const sin = Math.sin(-rot);
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          if (
            Math.abs(lx) < obs.width * 0.5 &&
            Math.abs(lz) < obs.depth * 0.5 &&
            p.y >= obsBaseY &&
            p.y < obsBaseY + obs.height
          ) {
            hit = true;
            if (obs.destructible) {
              this.damageDestructible(obs.id, p.damage, p.x, p.z);
            } else {
              this.particles.spawnBurst(p.x, p.y, p.z, 0x94a3b8, 4, 8, 0.22, 0.5);
            }
            break;
          }
        }
      }

      if (!hit) {
        for (const b of this.barrels) {
          if (!b.intact) continue;
          const bY = getArenaTerrainHeight(arena.id, b.x, b.z);
          if (Math.abs(p.y - (bY + 1.0)) < 2.6 && Math.hypot(p.x - b.x, p.z - b.z) < 1.5 + p.radius) {
            hit = true;
            this.detonateLocalBarrel(b, p.ownerId);
            break;
          }
        }
      }

      let directHitId: string | null = null;
      if (!hit) {
        for (const c of this.combatants) {
          if (!c.alive || c.id === p.ownerId) continue;
          const rad = VEHICLES[c.vehicleId].physics.radius + p.radius;
          if (Math.hypot(p.x - c.x, p.z - c.z) < rad && Math.abs(p.y - (c.y + 1.2)) < 2.2) {
            hit = true;
            directHitId = c.id;
            this.applyLocalDamage(c, p.damage, p.ownerId);
            const col = p.kind === 'energy_bolt' ? 0x22d3ee : 0xfacc15;
            this.particles.spawnBurst(p.x, p.y, p.z, col, 7, 13, 0.3, 0.75);
            break;
          }
        }
      }

      if (hit) {
        if (p.kind === 'storm_shell' || p.kind === 'super_missile') {
          const splashRadius = p.kind === 'storm_shell' ? 9.5 : 6.5;
          this.particles.spawnExplosion(p.x, p.y, p.z, splashRadius + 2);
          audioEngine.playExplosion(true);
          this.triggerCameraShake(p.kind === 'storm_shell' ? 0.9 : 0.65, p.x, p.z);
          for (const other of this.combatants) {
            if (!other.alive || other.id === p.ownerId || other.id === directHitId) continue;
            const d = Math.hypot(other.x - p.x, other.z - p.z);
            if (d < splashRadius && !hasCoverBetween(p.x, p.y, p.z, other.x, other.y + 1.2, other.z, arena, this.destroyedIds)) {
              this.applyLocalDamage(other, p.damage * 0.55 * (1 - d / (splashRadius + 1)), p.ownerId);
            }
          }
        } else if (p.kind === 'rocket' || p.kind === 'missile' || p.kind === 'barrage') {
          this.particles.spawnExplosion(p.x, p.y, p.z, 6);
          audioEngine.playExplosion(false);
        } else if (p.kind === 'energy_bolt') {
          this.particles.spawnBurst(p.x, p.y, p.z, 0x22d3ee, 10, 15, 0.34, 0.9);
          audioEngine.playExplosion(false);
        }
        this.removeProjectileMesh(p.id);
      } else {
        const mesh = this.projectileMeshes.get(p.id);
        if (mesh) {
          mesh.position.set(p.x, p.y, p.z);
          mesh.rotation.y = p.rotY;
        }
        kept.push(p);
      }
    }
    this.projectiles = kept;

    // Rule 10: Check Last Car Standing (disabled in Exploration Mode)
    if (!isExploration) {
      const remaining = this.combatants.filter((c) => c.alive);
      if (remaining.length <= 1) {
        this.finishSoloMatch(remaining[0] || null);
      }
    }
  }

  private hasMissileLineOfSight(
    px: number,
    py: number,
    pz: number,
    tx: number,
    ty: number,
    tz: number,
    arena: (typeof ARENAS)[ArenaId]
  ): boolean {
    return !hasCoverBetween(px, py, pz, tx, ty + 1.2, tz, arena, this.destroyedIds);
  }

  private executeWeaponShot(
    c: LocalCombatant,
    activeWeapon: WeaponType,
    arena: (typeof ARENAS)[ArenaId]
  ): void {
    const wCat = WEAPON_PICKUP_CATALOG[activeWeapon];
    if (activeWeapon === 'land_mine') {
      const mine: LandMineSnapshot = {
        id: `${c.id}_mine_${Date.now()}_${Math.random()}`,
        ownerId: c.id,
        x: c.x - Math.sin(c.rotY) * (VEHICLES[c.vehicleId].physics.radius + 1.1),
        y: c.y,
        z: c.z - Math.cos(c.rotY) * (VEHICLES[c.vehicleId].physics.radius + 1.1),
        armTimer: 0.55,
        ttl: 34,
      };
      this.mines.push(mine);
      const mesh = createLandMineTrapMesh();
      mesh.position.set(mine.x, mine.y, mine.z);
      this.mineMeshes.set(mine.id, mesh);
      this.scene.add(mesh);
    } else {
      const aiAimError = c.isAi
        ? (Math.random() - 0.5) *
          (this.aiDifficulty === 'easy' ? 0.52 : this.aiDifficulty === 'normal' ? 0.24 : 0.08)
        : 0;
      for (let b = 0; b < wCat.burstCount; b++) {
        const angle = c.rotY + aiAimError + (Math.random() - 0.5) * wCat.spread;
        const sideOff = wCat.burstCount > 1 ? (b === 0 ? -0.55 : 0.55) : 0;
        const kind =
          activeWeapon === 'rocket_launcher'
            ? 'rocket'
            : activeWeapon === 'missile'
            ? 'missile'
            : activeWeapon === 'energy_cannon'
            ? 'energy_bolt'
            : 'bullet';
        const slopeVy = arenaHasTerrain(arena.id)
          ? Math.max(-16, Math.min(16, getArenaForwardSlope(arena.id, c.x, c.z, angle) * wCat.projectileSpeed * 0.72))
          : 0;
        this.spawnLocalProjectile({
          id: `${c.id}_${Date.now()}_${Math.random()}`,
          ownerId: c.id,
          kind,
          x: c.x + Math.sin(c.rotY) * 2.4 + Math.cos(c.rotY) * sideOff,
          y: c.y + 1.35,
          z: c.z + Math.cos(c.rotY) * 2.4 - Math.sin(c.rotY) * sideOff,
          vx: Math.sin(angle) * wCat.projectileSpeed + c.vx * 0.25,
          vy: slopeVy,
          vz: Math.cos(angle) * wCat.projectileSpeed + c.vz * 0.25,
          rotY: angle,
          damage: wCat.damage,
          radius: kind === 'bullet' ? 0.55 : 0.9,
          ttl: kind === 'missile' ? 2.2 : 1.75,
        });
      }
      if (activeWeapon === 'energy_cannon') {
        this.particles.spawnBurst(
          c.x + Math.sin(c.rotY) * 2.5,
          c.y + 1.4,
          c.z + Math.cos(c.rotY) * 2.5,
          0x22d3ee,
          6,
          9,
          0.24,
          0.65
        );
      }
    }
    if (c.id === this.opts.localPlayerId) {
      audioEngine.playFire(activeWeapon);
    }
  }

  private spawnLocalProjectile(p: LocalProjectile): void {
    this.projectiles.push(p);
    const mesh = this.createProjectileMesh(p.kind);
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.y = p.rotY;
    this.projectileMeshes.set(p.id, mesh);
    this.scene.add(mesh);
  }

  private removeProjectileMesh(id: string): void {
    const mesh = this.projectileMeshes.get(id);
    if (mesh) {
      this.scene.remove(mesh);
      this.projectileMeshes.delete(id);
    }
  }

  private removeMineMesh(id: string): void {
    const mesh = this.mineMeshes.get(id);
    if (mesh) {
      this.scene.remove(mesh);
      this.mineMeshes.delete(id);
    }
  }

  private damageDestructible(id: string, amount: number, hitX: number, hitZ: number): void {
    const state = this.destructibles.get(id);
    if (!state || !state.intact) return;
    state.hp -= amount;
    if (state.hp <= 0) {
      state.hp = 0;
      state.intact = false;
      this.destroyedIds.add(id);
      const mesh = this.destructibleMeshes.get(id);
      if (mesh) mesh.visible = false;
      this.particles.spawnBurst(hitX, 1.2, hitZ, 0xb45309, 12, 15, 0.48, 0.95);
      audioEngine.playExplosion(false);
      this.triggerCameraShake(0.35, hitX, hitZ);
    } else {
      this.particles.spawnBurst(hitX, 1.1, hitZ, 0xd97706, 5, 9, 0.25, 0.6);
    }
  }

  private detonateLocalBarrel(barrel: BarrelState, attackerId: string): void {
    barrel.intact = false;
    barrel.respawnTimer = 18;
    const arena = ARENAS[this.opts.arenaId];
    const bY = getArenaTerrainHeight(this.opts.arenaId, barrel.x, barrel.z);
    const mesh = this.barrelMeshes.get(barrel.id);
    if (mesh) mesh.visible = false;
    this.particles.spawnExplosion(barrel.x, bY + 1, barrel.z, 13);
    audioEngine.playExplosion(true);
    this.triggerCameraShake(0.9, barrel.x, barrel.z);

    for (const c of this.combatants) {
      if (!c.alive || Math.abs(c.y - (bY + 1)) > 4.0) continue;
      const d = Math.hypot(c.x - barrel.x, c.z - barrel.z);
      if (
        d < 13 &&
        !hasCoverBetween(barrel.x, bY + 1.1, barrel.z, c.x, c.y + 1.2, c.z, arena, this.destroyedIds)
      ) {
        this.applyLocalDamage(c, 65 * (1 - d / 14), attackerId);
      }
    }
  }

  private notifyExplorePickup(kind: PickupKind, weaponType?: WeaponType): void {
    const spec = VEHICLES[this.opts.vehicleId] || VEHICLES.kijang_tempur;
    if (kind === 'weapon' && weaponType && WEAPON_PICKUP_CATALOG[weaponType]) {
      const cat = WEAPON_PICKUP_CATALOG[weaponType];
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'weapon',
        weaponType,
        title: `LOKASI SENJATA: ${cat.name}`,
        subtitle: `${cat.shortDesc} · Tersedia di titik ini pada Battle Mode`,
        expiresAt: Date.now() + 3200,
      };
    } else if (kind === 'special') {
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'special',
        title: 'TITIK PALUHOMBO SPECIAL CRATE',
        subtitle: `Mengaktifkan ${spec.special.name} saat Battle Mode`,
        expiresAt: Date.now() + 3400,
      };
    } else if (kind === 'repair') {
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'repair',
        title: 'TITIK PERBAIKAN KENDARAAN',
        subtitle: 'Memulihkan HP & Armor di Battle Mode',
        expiresAt: Date.now() + 2400,
      };
    } else if (kind === 'nitro') {
      this.pickupNotification = {
        id: `${Date.now()}_${Math.random()}`,
        kind: 'nitro',
        title: 'STASIUN NITRO TERISI',
        subtitle: 'Tangki turbo kendaraan terisi 100%',
        expiresAt: Date.now() + 2400,
      };
    }
  }

  private applyLocalDamage(target: LocalCombatant, rawAmount: number, attackerId: string): void {
    if (this.opts.mode === 'exploration' || !target.alive) return;
    const attacker = this.combatants.find((c) => c.id === attackerId);
    let diffScale = 1.0;
    if (attacker?.isAi && target.isAi) {
      diffScale = this.aiDifficulty === 'easy' ? 0.38 : this.aiDifficulty === 'normal' ? 0.68 : 0.92;
    } else if (attacker?.isAi && !target.isAi) {
      diffScale = this.aiDifficulty === 'easy' ? 0.65 : this.aiDifficulty === 'normal' ? 0.85 : 1.0;
    }
    const scaledRaw = rawAmount * diffScale;
    const dmg = target.shieldTimer > 0 ? scaledRaw * 0.25 : scaledRaw;
    target.hitFlash = 1;

    if (target.armor > 0) {
      const abs = Math.min(target.armor, dmg * 0.65);
      target.armor -= abs;
      target.hp -= dmg - abs;
    } else {
      target.hp -= dmg;
    }

    if (target.id === this.opts.localPlayerId) {
      this.triggerCameraShake(0.42, target.x, target.z);
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      this.eliminationOrder.push(target.id);
      const attacker = this.combatants.find((c) => c.id === attackerId);
      if (attacker && attacker.id !== target.id) {
        attacker.eliminations += 1;
      }
      this.pushKillFeed(
        `${attacker ? attacker.name : 'Arena'} mengeliminasi ${target.name}`,
        attacker?.id === this.opts.localPlayerId
      );
      this.particles.spawnExplosion(target.x, target.y + 1.2, target.z, 12);
      audioEngine.playExplosion(true);
      this.hitstopTimer = 0.05;
      this.triggerCameraShake(1.0, target.x, target.z);
    }
  }

  private finishSoloMatch(winner: LocalCombatant | null): void {
    if (this.finished) return;
    this.finished = true;

    const total = this.combatants.length;
    if (winner) winner.placement = 1;
    let rank = total;
    for (const id of this.eliminationOrder) {
      const c = this.combatants.find((x) => x.id === id);
      if (c && c.placement === 0) c.placement = rank--;
    }
    for (const c of this.combatants) {
      if (c.placement === 0) c.placement = 1;
    }

    if (winner?.id === this.opts.localPlayerId) {
      audioEngine.playVictory();
    }

    const record: MatchRecord = {
      id: `${Date.now()}`,
      timestamp: new Date().toISOString(),
      arenaId: this.opts.arenaId,
      mode: 'solo_ai',
      aiDifficulty: this.aiDifficulty,
      winnerName: winner ? winner.name : 'Seri',
      winnerAbsen: winner?.nomorAbsen,
      winnerVehicleId: winner ? winner.vehicleId : this.opts.vehicleId,
      winnerEliminations: winner ? winner.eliminations : 0,
      playerCount: 1,
      aiCount: this.combatants.filter((c) => c.isAi).length,
      durationSec: Math.round(this.elapsedSec),
      participants: this.combatants.map((c) => ({
        name: c.name,
        nomorAbsen: c.nomorAbsen,
        vehicleId: c.vehicleId,
        isAi: c.isAi,
        eliminations: c.eliminations,
        survivedSec: Math.round(c.survivedSec),
        placement: c.placement,
        defeated: c.placement !== 1,
      })),
    };

    this.opts.onMatchFinish(record, this.combatants);
  }

  private pushKillFeed(text: string, isHighlight = false): void {
    this.killFeed.unshift({
      id: `${Date.now()}_${Math.random()}`,
      text,
      timestamp: Date.now(),
      isHighlight,
    });
    if (this.killFeed.length > 4) this.killFeed = this.killFeed.slice(0, 4);
  }

  private triggerCameraShake(amount: number, worldX: number, worldZ: number): void {
    const player = this.combatants.find((c) => c.id === this.opts.localPlayerId);
    if (!player) return;
    const d = Math.hypot(player.x - worldX, player.z - worldZ);
    const falloff = Math.max(0, 1 - d / 55);
    this.cameraShake = Math.min(1.4, this.cameraShake + amount * falloff);
  }

  private updateVisuals(dt: number): void {
    // Animate flowing river / mountain gorge stream water
    if (this.animatedWaterTex) {
      this.animatedWaterTex.offset.y -= dt * 0.35;
    }

    // Gentle volumetric mist drift on Pegunungan Lawu
    if (this.mistLayers.length > 0) {
      for (const m of this.mistLayers) {
        m.mesh.position.x = m.baseX + Math.sin(this.elapsedSec * m.speed + m.phase) * 7.5;
        m.mesh.position.z = m.baseZ + Math.cos(this.elapsedSec * m.speed * 0.7 + m.phase) * 4.2;
      }
    }

    // Animate all visible 3D weapon pickups & Paluhombo Special Crates
    for (const rig of this.pickupRigs.values()) {
      if (rig.root.visible) {
        rig.update(this.elapsedSec, dt);
      }
    }

    // Subtle rotation on placed Land Mines
    for (const mineMesh of this.mineMeshes.values()) {
      mineMesh.rotation.y += dt * 1.4;
    }

    const hasTerrain = arenaHasTerrain(this.opts.arenaId);

    for (const c of this.combatants) {
      const rig = this.vehicleRigs.get(c.id);
      if (!rig) continue;

      if (!c.alive) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;

      if (this.opts.mode === 'multiplayer_ffa') {
        rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, c.x, 18, dt);
        rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, c.y, 18, dt);
        rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, c.z, 18, dt);

        let diff = c.rotY - rig.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rig.root.rotation.y += diff * (1 - Math.exp(-16 * dt));
      } else {
        rig.root.position.set(c.x, c.y, c.z);
        rig.root.rotation.y = c.rotY;
      }

      // Tilt chassis pitch/roll subtly to hug mountain terrain slopes
      if (hasTerrain) {
        const px = rig.root.position.x;
        const pz = rig.root.position.z;
        const ry = rig.root.rotation.y;
        const sinY = Math.sin(ry);
        const cosY = Math.cos(ry);
        const onBridge =
          Math.abs(px - 12) < 7.2 && Math.abs(pz - 18) < 16 && rig.root.position.y > 4.4;
        let targetPitch = 0;
        let targetRoll = 0;
        if (!onBridge) {
          const hF = getArenaTerrainHeight(this.opts.arenaId, px + sinY * 1.6, pz + cosY * 1.6);
          const hB = getArenaTerrainHeight(this.opts.arenaId, px - sinY * 1.6, pz - cosY * 1.6);
          const hL = getArenaTerrainHeight(this.opts.arenaId, px + cosY * 1.1, pz - sinY * 1.1);
          const hR = getArenaTerrainHeight(this.opts.arenaId, px - cosY * 1.1, pz + sinY * 1.1);
          const surf = getArenaSurfaceProfile(this.opts.arenaId, px, pz, rig.root.position.y);
          const jitter =
            c.speed > 4 && surf.bumpAmplitude > 0
              ? Math.sin(this.elapsedSec * 24 + c.x) * surf.bumpAmplitude * 0.35
              : 0;
          targetPitch = Math.max(-0.18, Math.min(0.18, Math.atan2(hB - hF, 3.2) + jitter));
          targetRoll = Math.max(-0.12, Math.min(0.12, Math.atan2(hL - hR, 2.2) + jitter * 0.25));
        }
        rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, targetPitch, 10, dt);
        rig.root.rotation.z = THREE.MathUtils.damp(rig.root.rotation.z, targetRoll, 10, dt);
      } else {
        rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, 0, 12, dt);
        rig.root.rotation.z = THREE.MathUtils.damp(rig.root.rotation.z, 0, 12, dt);
      }

      const dxCam = rig.root.position.x - this.camera.position.x;
      const dzCam = rig.root.position.z - this.camera.position.z;
      const distCamSq = dxCam * dxCam + dzCam * dzCam;

      // Wheel spin (skipped beyond 55m where LOD simplifies wheels)
      if (distCamSq < 55 * 55) {
        for (const w of rig.wheels) {
          w.rotation.x += c.speed * dt * 1.4;
        }
      }

      // Shield visibility
      rig.shieldMesh.visible = c.shieldTimer > 0;
      if (rig.shieldMesh.visible) {
        rig.shieldMesh.rotation.y += dt * 2.5;
      }

      // Special activation visual & chassis animation
      const spType = c.specialWeapon || VEHICLES[c.vehicleId]?.special.type || null;
      rig.updateSpecialActivation(spType, c.specialActivationTimer || 0);

      // Nitro flames (skipped for very far opponents)
      const showNitro = distCamSq < 60 * 60 && c.speed > 26 && c.nitro > 4;
      for (const fl of rig.nitroFlames) {
        fl.visible = showNitro;
        if (showNitro) {
          fl.scale.setScalar(0.85 + Math.random() * 0.45);
        }
      }

      // Equipped arena weapon pod visibility (primary or missile slot)
      const activePodWeapon =
        c.equippedWeapon && c.weaponAmmo > 0
          ? c.equippedWeapon
          : c.missileWeapon && (c.missileAmmo ?? 0) > 0
          ? c.missileWeapon
          : null;
      rig.setEquippedWeapon(activePodWeapon);

      // Update overhead nameplate (hidden beyond 92m for cleaner HUD & lower draw cost)
      if (distCamSq > 92 * 92 && c.id !== this.opts.localPlayerId) {
        rig.setNameplateVisible(false);
      } else {
        rig.updateNameplate(
          c.name,
          c.nomorAbsen,
          c.hp,
          c.maxHp,
          Boolean(activePodWeapon),
          c.id === this.opts.localPlayerId
        );
      }

      // Hit flash emissive
      const flash = Math.max(0, c.hitFlash);
      for (const mat of rig.paintMaterials) {
        if (flash > 0.05) {
          mat.emissive.copy(_flashColor);
          mat.emissiveIntensity = flash * 0.9;
        } else {
          mat.emissive.copy(_origColor).setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }

      // 4-stage visual damage warnings: scratches (<70%), light smoke (<40%), thick dark smoke & sparks (<20%)
      const hpRatio = c.hp / Math.max(1, c.maxHp);
      rig.setDamageStage(hpRatio);

      const smokeBudget = this.isMobile ? 36 : 70;
      if (hpRatio < 0.4 && distCamSq < 85 * 85 && this.particles.getActiveCount() < smokeBudget) {
        const hoodX = rig.root.position.x + Math.sin(rig.root.rotation.y) * 1.45;
        const hoodY = rig.root.position.y + 1.3;
        const hoodZ = rig.root.position.z + Math.cos(rig.root.rotation.y) * 1.45;
        if (hpRatio < 0.2) {
          if (Math.random() < Math.min(0.65, dt * 16)) {
            this.particles.spawnBurst(hoodX, hoodY, hoodZ, 0x334155, 2, 4.2, 0.72, 1.35, -3.2);
          }
          if (Math.random() < Math.min(0.35, dt * 8)) {
            this.particles.spawnBurst(hoodX, hoodY - 0.1, hoodZ, 0xf97316, 1, 5.5, 0.3, 0.65, 2.0);
          }
        } else if (Math.random() < Math.min(0.4, dt * 8.5)) {
          this.particles.spawnBurst(hoodX, hoodY, hoodZ, 0x94a3b8, 1, 3.4, 0.58, 1.05, -2.5);
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const player =
      this.combatants.find((c) => c.id === this.opts.localPlayerId && c.alive) ||
      this.combatants.find((c) => c.alive);
    if (!player) return;

    const rig = this.vehicleRigs.get(player.id);
    const px = rig ? rig.root.position.x : player.x;
    const py = rig ? rig.root.position.y : player.y;
    const pz = rig ? rig.root.position.z : player.z;
    const rotY = rig ? rig.root.rotation.y : player.rotY;

    const speedBoostDist = Math.min(4.5, player.speed * 0.1);
    let dampRate = 7.5;

    if (this.cameraMode === 'far') {
      const dist = 23 + speedBoostDist * 1.25;
      const height = 12.2 + speedBoostDist * 0.35;
      _camDesired.set(px - Math.sin(rotY) * dist, py + height, pz - Math.cos(rotY) * dist);
      _lookTarget.set(px + Math.sin(rotY) * 7, py + 2.0, pz + Math.cos(rotY) * 7);
    } else if (this.cameraMode === 'hood') {
      dampRate = 16;
      _camDesired.set(px + Math.sin(rotY) * 0.65, py + 2.55, pz + Math.cos(rotY) * 0.65);
      _lookTarget.set(px + Math.sin(rotY) * 26, py + 1.9, pz + Math.cos(rotY) * 26);
    } else if (this.cameraMode === 'side') {
      dampRate = 10;
      const sideX = Math.cos(rotY);
      const sideZ = -Math.sin(rotY);
      _camDesired.set(px + sideX * 12.5 - Math.sin(rotY) * 3.2, py + 4.4, pz + sideZ * 12.5 - Math.cos(rotY) * 3.2);
      _lookTarget.set(px + Math.sin(rotY) * 2.5, py + 1.5, pz + Math.cos(rotY) * 2.5);
    } else if (this.cameraMode === 'top') {
      dampRate = 8.5;
      _camDesired.set(px - Math.sin(rotY) * 11, py + 31, pz - Math.cos(rotY) * 11);
      _lookTarget.set(px + Math.sin(rotY) * 5, py + 1.2, pz + Math.cos(rotY) * 5);
    } else {
      const followDist = 18.8 + speedBoostDist * 1.15;
      const followHeight = 9.4 + speedBoostDist * 0.3;
      _camDesired.set(
        px - Math.sin(rotY) * followDist,
        py + followHeight,
        pz - Math.cos(rotY) * followDist
      );
      _lookTarget.set(px + Math.sin(rotY) * 7.5, py + 1.9, pz + Math.cos(rotY) * 7.5);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, dampRate, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, dampRate, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, dampRate, dt);

    if (this.cameraShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.9;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.7;
      this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 9, dt);
    }

    this.camera.lookAt(_lookTarget);

    // Follow player cleanly on mobile with tight snapped shadow frustum to keep crisp shadows at 1024px
    if (this.isMobile && this.keyLight && this.keyLight.castShadow) {
      const snapX = Math.round(px / 2) * 2;
      const snapZ = Math.round(pz / 2) * 2;
      this.keyLight.target.position.set(snapX, py, snapZ);
      this.keyLight.position.set(
        snapX + this.keyLightOffset.x,
        py + this.keyLightOffset.y,
        snapZ + this.keyLightOffset.z
      );
      this.keyLight.target.updateMatrixWorld();
    }
  }

  private emitHud(): void {
    const player = this.combatants.find((c) => c.id === this.opts.localPlayerId) || null;
    const aliveCount = this.combatants.filter((c) => c.alive).length;
    const scoreboard: HudScoreboardEntry[] =
      this.opts.mode === 'exploration'
        ? []
        : [...this.combatants]
            .sort((a, b) => {
              if (a.alive !== b.alive) return a.alive ? -1 : 1;
              if (b.eliminations !== a.eliminations) return b.eliminations - a.eliminations;
              return b.hp - a.hp;
            })
            .map((c) => ({
              id: c.id,
              name: c.name,
              nomorAbsen: c.nomorAbsen,
              hp: c.hp,
              maxHp: c.maxHp,
              eliminations: c.eliminations,
              alive: c.alive,
              vehicleId: c.vehicleId,
              armed: Boolean(
                (c.equippedWeapon && c.weaponAmmo > 0) || (c.missileWeapon && (c.missileAmmo ?? 0) > 0)
              ),
            }));

    const activeNotif =
      this.pickupNotification && Date.now() < this.pickupNotification.expiresAt
        ? this.pickupNotification
        : null;

    const pickupBlips =
      this.opts.mode === 'exploration'
        ? this.pickups
            .filter((pk) => pk.kind === 'weapon' || pk.kind === 'special')
            .map((pk) => ({
              id: pk.id,
              kind: pk.kind,
              x: pk.x,
              z: pk.z,
            }))
        : undefined;

    this.opts.onHudUpdate({
      player: player ? { ...player } : null,
      aliveCount,
      totalCount: this.combatants.length,
      elapsedSec: this.elapsedSec,
      radarBlips: this.combatants.map((c) => ({
        id: c.id,
        x: c.x,
        z: c.z,
        isPlayer: c.id === this.opts.localPlayerId,
        alive: c.alive,
      })),
      pickupBlips,
      cameraMode: this.cameraMode,
      killFeed: [...this.killFeed],
      scoreboard,
      pickupNotification: activeNotif,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);

    this.particles.dispose();
    this.projBulletGeo.dispose();
    this.projRocketGeo.dispose();
    this.projMissileGeo.dispose();
    this.projEnergyGeo.dispose();
    this.projSuperMissileGeo.dispose();
    this.projBarrageGeo.dispose();
    this.projSonicGeo.dispose();
    this.projStormGeo.dispose();
    this.projBulletMat.dispose();
    this.projRocketMat.dispose();
    this.projMissileMat.dispose();
    this.projEnergyMat.dispose();
    this.projSuperMissileMat.dispose();
    this.projBarrageMat.dispose();
    this.projSonicMat.dispose();
    this.projStormMat.dispose();
    this.envTex.dispose();
    this.contactShadowTex.dispose();

    for (const rig of this.vehicleRigs.values()) {
      rig.disposeNameplate();
    }
    for (const d of this.arenaDisposables) {
      d.dispose();
    }
    this.scene.clear();
    this.renderer.dispose();
  }
}
