import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import crypto from 'crypto';
import {
  AiDifficulty,
  ArenaId,
  ArenaSpec,
  BarrelState,
  CombatInput,
  CombatantSnapshot,
  DestructibleState,
  LandMineSnapshot,
  MatchRecord,
  PickupState,
  ProjectileSnapshot,
  RoomMember,
  RoomSummary,
  VehicleId,
  WeaponType,
} from '../src/types/game';
import { ARENAS, WEAPON_PICKUP_CATALOG } from '../src/data/arenas';
import {
  arenaHasTerrain,
  getArenaForwardSlope,
  getArenaSurfaceProfile,
  getArenaTerrainHeight,
} from '../src/data/mountainTerrain';
import { VEHICLES } from '../src/data/vehicles';
import { BotMemory, computeSmartBotInput, createBotMemory } from '../src/game/ai/BotController';
import { hasCoverBetween } from '../src/game/combat/CoverOcclusion';
import { recordMatchResult } from './storage';

interface PlayerConn {
  id: string;
  namaLengkap: string;
  nomorAbsen: string;
  vehicleId: VehicleId;
  ready: boolean;
  ws: WebSocket;
  input: CombatInput;
}

interface ServerCombatant extends CombatantSnapshot {
  fireCooldown: number;
  fireMaxCooldown: number;
  missileCooldown: number;
  missileMaxCooldown: number;
  specialCooldown: number;
  placement: number;
  aiPhaseTimer: number;
  aiSteerBias: number;
  aiEvadeTimer: number;
  aiMem?: BotMemory;
}

interface ServerProjectile extends ProjectileSnapshot {
  ttl: number;
}

interface GameRoom {
  id: string;
  name: string;
  arenaId: ArenaId;
  aiDifficulty: AiDifficulty;
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  members: Map<string, PlayerConn>;
  combatants: Map<string, ServerCombatant>;
  projectiles: ServerProjectile[];
  mines: LandMineSnapshot[];
  barrels: BarrelState[];
  pickups: PickupState[];
  destructibles: DestructibleState[];
  startedAt: number;
  elapsedSec: number;
  eliminationOrder: string[];
  tickTimer?: NodeJS.Timeout;
}

const DEFAULT_INPUT: CombatInput = {
  throttle: 0,
  steer: 0,
  firePrimary: false,
  fireMissile: false,
  fireSpecial: false,
  nitro: false,
  handbrake: false,
};

const AI_NAMES = [
  'Bima AI',
  'Garuda AI',
  'Gatot AI',
  'Srikandi AI',
  'Arjuna AI',
];

const AI_VEHICLES: VehicleId[] = [
  'kijang_tempur',
  'angkot_thunder',
  'pikap_garuda',
  'jeep_rimba',
  'sedan_pantura',
  'truk_badai',
];

const WEAPON_KEYS: WeaponType[] = [
  'rocket_launcher',
  'missile',
  'machine_gun',
  'land_mine',
  'energy_cannon',
];

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export class MultiplayerRoomManager {
  private wss: WebSocketServer;
  private rooms = new Map<string, GameRoom>();
  private clientRoomMap = new Map<WebSocket, { roomId: string; playerId: string }>();

  constructor(server: Server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws) => this.handleConnection(ws));

    // Create default open classroom room
    this.createRoom('ruang-paluhombo-1', 'Ruang Utama Paluhombo 02', 'kampung_nusantara', '');
  }

  public getRoomSummaries(): RoomSummary[] {
    const list: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      const host = room.members.get(room.hostId);
      list.push({
        id: room.id,
        name: room.name,
        arenaId: room.arenaId,
        status: room.status,
        playerCount: room.members.size,
        maxPlayers: 8,
        hostName: host ? host.namaLengkap : 'Menunggu Pemain',
      });
    }
    return list;
  }

  public closeRoom(roomId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    if (room.tickTimer) clearInterval(room.tickTimer);
    for (const m of room.members.values()) {
      this.send(m.ws, { type: 'room:closed', reason: 'Ruangan ditutup oleh Guru.' });
    }
    if (room.id === 'ruang-paluhombo-1') {
      room.members.clear();
      room.combatants.clear();
      room.projectiles = [];
      room.mines = [];
      room.destructibles = [];
      room.status = 'waiting';
      room.hostId = '';
      return true;
    }
    this.rooms.delete(roomId);
    return true;
  }

  private createRoom(
    id: string,
    name: string,
    arenaId: ArenaId,
    hostId: string,
    aiDifficulty: AiDifficulty = 'easy'
  ): GameRoom {
    const room: GameRoom = {
      id,
      name,
      arenaId,
      aiDifficulty,
      status: 'waiting',
      hostId,
      members: new Map(),
      combatants: new Map(),
      projectiles: [],
      mines: [],
      barrels: [],
      pickups: [],
      destructibles: [],
      startedAt: 0,
      elapsedSec: 0,
      eliminationOrder: [],
    };
    this.rooms.set(id, room);
    return room;
  }

  private handleConnection(ws: WebSocket): void {
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        this.handleMessage(ws, msg);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      const ref = this.clientRoomMap.get(ws);
      if (!ref) return;
      this.clientRoomMap.delete(ws);
      this.removePlayerFromRoom(ref.roomId, ref.playerId);
    });
  }

  private handleMessage(ws: WebSocket, msg: Record<string, unknown>): void {
    const type = String(msg.type || '');

    if (type === 'room:list') {
      this.send(ws, { type: 'room:list', rooms: this.getRoomSummaries() });
      return;
    }

    if (type === 'room:join') {
      const playerId = String(msg.playerId || crypto.randomUUID());
      const namaLengkap = String(msg.namaLengkap || 'Siswa').slice(0, 60);
      const nomorAbsen = String(msg.nomorAbsen || '0').slice(0, 15);
      const vehicleId = (VEHICLES[msg.vehicleId as VehicleId] ? msg.vehicleId : 'kijang_tempur') as VehicleId;
      const requestedArena = (ARENAS[msg.arenaId as ArenaId] ? msg.arenaId : 'kampung_nusantara') as ArenaId;
      const requestedDiff: AiDifficulty =
        msg.aiDifficulty === 'normal' || msg.aiDifficulty === 'hard' ? msg.aiDifficulty : 'easy';
      const requestedRoomId = String(msg.roomId || 'ruang-paluhombo-1').slice(0, 50);
      const roomName = String(msg.roomName || `Ruang ${namaLengkap}`).slice(0, 50);

      // Leave previous room if any
      const prev = this.clientRoomMap.get(ws);
      if (prev) {
        this.removePlayerFromRoom(prev.roomId, prev.playerId);
      }

      let room = this.rooms.get(requestedRoomId);
      if (!room) {
        room = this.createRoom(requestedRoomId, roomName, requestedArena, playerId, requestedDiff);
      }

      if (room.status === 'playing') {
        this.send(ws, { type: 'room:error', message: 'Pertandingan di ruang ini sedang berlangsung.' });
        return;
      }

      if (room.members.size >= 8) {
        this.send(ws, { type: 'room:error', message: 'Ruangan sudah penuh (maksimal 8 pemain).' });
        return;
      }

      if (!room.hostId || !room.members.has(room.hostId)) {
        room.hostId = playerId;
        room.arenaId = requestedArena;
        room.aiDifficulty = requestedDiff;
      }

      const conn: PlayerConn = {
        id: playerId,
        namaLengkap,
        nomorAbsen,
        vehicleId,
        ready: true,
        ws,
        input: { ...DEFAULT_INPUT },
      };

      room.members.set(playerId, conn);
      this.clientRoomMap.set(ws, { roomId: room.id, playerId });
      this.broadcastLobby(room);
      return;
    }

    if (type === 'room:update_setup') {
      const ref = this.clientRoomMap.get(ws);
      if (!ref) return;
      const room = this.rooms.get(ref.roomId);
      if (!room || room.status !== 'waiting') return;
      const member = room.members.get(ref.playerId);
      if (!member) return;

      if (msg.vehicleId && VEHICLES[msg.vehicleId as VehicleId]) {
        member.vehicleId = msg.vehicleId as VehicleId;
      }
      if (room.hostId === ref.playerId) {
        if (msg.arenaId && ARENAS[msg.arenaId as ArenaId]) {
          room.arenaId = msg.arenaId as ArenaId;
        }
        if (msg.aiDifficulty === 'easy' || msg.aiDifficulty === 'normal' || msg.aiDifficulty === 'hard') {
          room.aiDifficulty = msg.aiDifficulty;
        }
      }
      this.broadcastLobby(room);
      return;
    }

    if (type === 'room:start') {
      const ref = this.clientRoomMap.get(ws);
      if (!ref) return;
      const room = this.rooms.get(ref.roomId);
      if (!room || room.status !== 'waiting') return;
      if (room.hostId !== ref.playerId) return;
      this.startMatch(room);
      return;
    }

    if (type === 'match:input') {
      const ref = this.clientRoomMap.get(ws);
      if (!ref) return;
      const room = this.rooms.get(ref.roomId);
      if (!room || room.status !== 'playing') return;
      const member = room.members.get(ref.playerId);
      if (!member) return;
      const inp = msg.input as Partial<CombatInput> | undefined;
      if (!inp) return;
      member.input = {
        throttle: Math.max(-1, Math.min(1, Number(inp.throttle) || 0)),
        steer: Math.max(-1, Math.min(1, Number(inp.steer) || 0)),
        firePrimary: Boolean(inp.firePrimary),
        fireMissile: Boolean(inp.fireMissile),
        fireSpecial: Boolean(inp.fireSpecial),
        nitro: Boolean(inp.nitro),
        handbrake: Boolean(inp.handbrake),
      };
      return;
    }

    if (type === 'room:leave') {
      const ref = this.clientRoomMap.get(ws);
      if (!ref) return;
      this.clientRoomMap.delete(ws);
      this.removePlayerFromRoom(ref.roomId, ref.playerId);
    }
  }

  private removePlayerFromRoom(roomId: string, playerId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.members.delete(playerId);

    const combatant = room.combatants.get(playerId);
    if (combatant && combatant.alive) {
      combatant.alive = false;
      combatant.hp = 0;
      room.eliminationOrder.push(playerId);
    }

    if (room.members.size === 0) {
      if (room.tickTimer) clearInterval(room.tickTimer);
      room.tickTimer = undefined;
      if (room.id === 'ruang-paluhombo-1') {
        room.status = 'waiting';
        room.hostId = '';
        room.combatants.clear();
        room.projectiles = [];
        room.mines = [];
        room.destructibles = [];
      } else {
        this.rooms.delete(roomId);
      }
      return;
    }

    if (room.hostId === playerId) {
      const nextHost = room.members.keys().next().value;
      if (nextHost) room.hostId = nextHost;
    }

    if (room.status === 'waiting') {
      this.broadcastLobby(room);
    }
  }

  private broadcastLobby(room: GameRoom): void {
    const members: RoomMember[] = Array.from(room.members.values()).map((m) => ({
      id: m.id,
      namaLengkap: m.namaLengkap,
      nomorAbsen: m.nomorAbsen,
      vehicleId: m.vehicleId,
      ready: m.ready,
      isHost: m.id === room.hostId,
    }));

    const payload = {
      type: 'room:lobby',
      roomId: room.id,
      roomName: room.name,
      arenaId: room.arenaId,
      aiDifficulty: room.aiDifficulty,
      hostId: room.hostId,
      members,
    };

    for (const m of room.members.values()) {
      this.send(m.ws, payload);
    }
  }

  private startMatch(room: GameRoom): void {
    const arena = ARENAS[room.arenaId];
    room.status = 'playing';
    room.startedAt = Date.now();
    room.elapsedSec = 0;
    room.combatants.clear();
    room.projectiles = [];
    room.mines = [];
    room.eliminationOrder = [];

    room.barrels = arena.barrels.map((b) => ({
      id: b.id,
      x: b.x,
      z: b.z,
      intact: true,
      respawnTimer: 0,
    }));
    room.pickups = arena.pickups.map((p) => ({
      id: p.id,
      kind: p.kind,
      weaponType: p.weaponType,
      x: p.x,
      y: p.y ?? 0,
      z: p.z,
      active: true,
      respawnTimer: 0,
    }));
    room.destructibles = arena.obstacles
      .filter((o) => o.destructible)
      .map((o) => ({
        id: o.id,
        hp: o.maxHp ?? 35,
        maxHp: o.maxHp ?? 35,
        intact: true,
      }));

    let spawnIdx = 0;
    for (const member of room.members.values()) {
      const sp = arena.spawnPoints[spawnIdx % arena.spawnPoints.length];
      spawnIdx++;
      const spec = VEHICLES[member.vehicleId];
      // Rule 6: All vehicles start the match UNARMED
      room.combatants.set(member.id, {
        id: member.id,
        name: member.namaLengkap,
        nomorAbsen: member.nomorAbsen,
        vehicleId: member.vehicleId,
        isAi: false,
        x: sp.x,
        y: getArenaTerrainHeight(arena.id, sp.x, sp.z),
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
        specialMaxCooldown: spec.special.cooldown,
        specialActivationTimer: 0,
        survivedSec: 0,
        placement: 0,
        aiPhaseTimer: 0,
        aiSteerBias: 1,
        aiEvadeTimer: 0,
      });
    }

    // Rule 3: If only 1 player joins, automatically spawn AI opponents
    if (room.members.size === 1) {
      const botCount = 5;
      for (let i = 0; i < botCount; i++) {
        const sp = arena.spawnPoints[spawnIdx % arena.spawnPoints.length];
        spawnIdx++;
        const vId = AI_VEHICLES[(i + Math.floor(Math.random() * AI_VEHICLES.length)) % AI_VEHICLES.length];
        const spec = VEHICLES[vId];
        const botId = `ai_${i + 1}`;
        room.combatants.set(botId, {
          id: botId,
          name: AI_NAMES[i % AI_NAMES.length],
          nomorAbsen: `AI-${i + 1}`,
          vehicleId: vId,
          isAi: true,
          x: sp.x,
          y: getArenaTerrainHeight(arena.id, sp.x, sp.z),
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
          aiPhaseTimer: i * 0.7,
          aiSteerBias: i % 2 === 0 ? 1 : -1,
          aiEvadeTimer: 0,
          aiMem: createBotMemory(sp.x, sp.z, i),
        });
      }
    }

    const startMsg = {
      type: 'match:started',
      roomId: room.id,
      arenaId: room.arenaId,
      combatants: Array.from(room.combatants.values()),
    };
    for (const m of room.members.values()) {
      this.send(m.ws, startMsg);
    }

    // 30Hz authoritative server combat simulation
    const dt = 1 / 30;
    room.tickTimer = setInterval(() => this.stepMatch(room, dt), 33);
  }

  private stepMatch(room: GameRoom, dt: number): void {
    if (room.status !== 'playing') return;
    room.elapsedSec += dt;
    const arena = ARENAS[room.arenaId];
    const events: Array<Record<string, unknown>> = [];

    const aliveList = Array.from(room.combatants.values()).filter((c) => c.alive);
    const destroyedSet = new Set(room.destructibles.filter((d) => !d.intact).map((d) => d.id));

    // Update combatants
    for (const c of room.combatants.values()) {
      if (!c.alive) continue;
      c.survivedSec = room.elapsedSec;
      c.hitFlash = Math.max(0, c.hitFlash - dt * 4);
      c.fireCooldown = Math.max(0, c.fireCooldown - dt);
      c.missileCooldown = Math.max(0, c.missileCooldown - dt);
      c.specialCooldown = Math.max(0, c.specialCooldown - dt);
      c.specialActivationTimer = Math.max(0, c.specialActivationTimer - dt);
      c.shieldTimer = Math.max(0, c.shieldTimer - dt);
      c.specialCharge = c.specialCharges > 0 ? 1 : 0;

      const spec = VEHICLES[c.vehicleId];
      let input: CombatInput;

      if (c.isAi) {
        if (!c.aiMem) c.aiMem = createBotMemory(c.x, c.z, 0);
        input = computeSmartBotInput(
          c,
          c.aiMem,
          aliveList,
          arena,
          room.pickups,
          room.projectiles,
          dt,
          destroyedSet,
          room.aiDifficulty
        );
      } else {
        input = room.members.get(c.id)?.input || DEFAULT_INPUT;
      }

      const usingNitro = input.nitro && c.nitro > 4 && input.throttle > 0.1;
      if (usingNitro) {
        c.nitro = Math.max(0, c.nitro - 36 * dt);
      } else {
        c.nitro = Math.min(100, c.nitro + 12 * dt);
      }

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
      const forwardX = Math.sin(c.rotY);
      const forwardZ = Math.cos(c.rotY);

      const forwardSpeed = c.vx * forwardX + c.vz * forwardZ;
      const steerFactor = Math.min(1, Math.abs(forwardSpeed) / 4.5 + 0.52);
      const reverseSign = forwardSpeed < -1 ? -1 : 1;
      const turnBonus = input.handbrake ? 1.28 : 1.0;
      c.rotY += input.steer * spec.physics.turnRate * steerFactor * reverseSign * turnBonus * dt;

      const accelForce =
        input.throttle >= 0
          ? input.throttle * spec.physics.accel * boostMult * surfaceAccelMult
          : forwardSpeed > 2.5
          ? input.throttle * spec.physics.reverseSpeed * 2.1 * surfaceAccelMult
          : input.throttle * spec.physics.reverseSpeed * 1.4 * surfaceAccelMult;

      c.vx += Math.sin(c.rotY) * accelForce * dt;
      c.vz += Math.cos(c.rotY) * accelForce * dt;

      if (hasTerrain && Math.abs(slope) > 0.025) {
        c.vx -= Math.sin(c.rotY) * slope * 9.5 * dt;
        c.vz -= Math.cos(c.rotY) * slope * 9.5 * dt;
      }

      // Lateral grip vs drift
      const rightX = Math.cos(c.rotY);
      const rightZ = -Math.sin(c.rotY);
      const fwdVel = c.vx * Math.sin(c.rotY) + c.vz * Math.cos(c.rotY);
      const latVel = c.vx * rightX + c.vz * rightZ;
      const grip = (input.handbrake ? 0.94 : spec.physics.driftFactor) * (1 - (1 - surf.gripMult) * 0.5);
      const dampedLat = latVel * Math.pow(grip, dt * 60);
      const dampedFwd = fwdVel * Math.pow(0.985, dt * 60);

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

      // Continuous terrain elevation + ramp & bridge / Jalan Layang overpass deck height check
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

      // Shallow river water drag when crossing outside bridges
      if (
        arena.riverX !== undefined &&
        arena.riverWidth !== undefined &&
        c.y < 0.3 &&
        Math.abs(c.x - arena.riverX) < arena.riverWidth * 0.46
      ) {
        c.vx *= Math.pow(0.96, dt * 60);
        c.vz *= Math.pow(0.96, dt * 60);
      }

      // Arena perimeter collision
      const distFromCenter = Math.hypot(c.x, c.z);
      const maxR = arena.radius - spec.physics.radius;
      if (distFromCenter > maxR) {
        const nx = c.x / distFromCenter;
        const nz = c.z / distFromCenter;
        c.x = nx * maxR;
        c.z = nz * maxR;
        const dot = c.vx * nx + c.vz * nz;
        if (dot > 0) {
          c.vx -= 1.4 * dot * nx;
          c.vz -= 1.4 * dot * nz;
        }
      }

      // Obstacle collisions (terrain-base & height-aware)
      for (const obs of arena.obstacles) {
        const dState = obs.destructible ? room.destructibles.find((d) => d.id === obs.id) : undefined;
        if (obs.destructible && dState && !dState.intact) continue;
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
          if (obs.destructible && dState && c.speed > 8.5) {
            dState.hp = 0;
            dState.intact = false;
            events.push({ kind: 'shatter', x: obs.x, z: obs.z });
            c.vx *= 0.85;
            c.vz *= 0.85;
            continue;
          }
          const penX = halfW - Math.abs(lx);
          const penZ = halfD - Math.abs(lz);
          let pushLx = 0;
          let pushLz = 0;
          if (penX < penZ) {
            pushLx = lx >= 0 ? penX : -penX;
          } else {
            pushLz = lz >= 0 ? penZ : -penZ;
          }
          const invCos = Math.cos(rot);
          const invSin = Math.sin(rot);
          const wx = pushLx * invCos - pushLz * invSin;
          const wz = pushLx * invSin + pushLz * invCos;
          c.x += wx;
          c.z += wz;
          c.vx *= 0.65;
          c.vz *= 0.65;
        }
      }

      // Primary fire (machine_gun, energy_cannon, land_mine)
      if (input.firePrimary && c.equippedWeapon && c.weaponAmmo > 0 && c.fireCooldown <= 0) {
        const activeWeapon = c.equippedWeapon;
        const wCat = WEAPON_PICKUP_CATALOG[activeWeapon];
        const primaryCd = c.isAi
          ? room.aiDifficulty === 'easy'
            ? 5.0 + Math.random() * 1.4
            : room.aiDifficulty === 'normal'
            ? 4.2 + Math.random() * 1.3
            : 3.8 + Math.random() * 1.0
          : wCat.cooldown;
        c.fireCooldown = primaryCd;
        c.fireMaxCooldown = primaryCd;
        c.weaponAmmo = Math.max(0, c.weaponAmmo - 1);
        if (c.weaponAmmo === 0) {
          c.equippedWeapon = null;
        }
        this.spawnServerWeaponShot(room, c, activeWeapon, spec, arena, events);
      }

      // Missile / Rocket fire (dedicated RUDAL or fallback on firePrimary when primary unarmed)
      const wantsMissile = Boolean(input.fireMissile) || (input.firePrimary && !c.equippedWeapon);
      if (wantsMissile && c.missileWeapon && (c.missileAmmo ?? 0) > 0 && c.missileCooldown <= 0) {
        const activeMissile = c.missileWeapon;
        const mCat = WEAPON_PICKUP_CATALOG[activeMissile];
        const missileCd = c.isAi
          ? room.aiDifficulty === 'easy'
            ? 10.0 + Math.random() * 3.0
            : room.aiDifficulty === 'normal'
            ? 8.5 + Math.random() * 2.5
            : 7.5 + Math.random() * 2.0
          : mCat.cooldown;
        c.missileCooldown = missileCd;
        c.missileMaxCooldown = missileCd;
        c.missileAmmo = Math.max(0, (c.missileAmmo ?? 0) - 1);
        if (c.missileAmmo === 0) {
          c.missileWeapon = null;
        }
        this.spawnServerWeaponShot(room, c, activeMissile, spec, arena, events);
      }

      // Special weapon (Requires picked-up Paluhombo Special Crate)
      if (input.fireSpecial && c.specialWeapon && c.specialCharges > 0 && c.specialCooldown <= 0) {
        const spType = c.specialWeapon;
        c.specialCharges = Math.max(0, c.specialCharges - 1);
        c.specialCharge = c.specialCharges > 0 ? 1 : 0;
        if (c.specialCharges === 0) {
          c.specialWeapon = null;
        }
        const specialCd = c.isAi
          ? room.aiDifficulty === 'easy'
            ? 20 + Math.random() * 6
            : room.aiDifficulty === 'normal'
            ? 17 + Math.random() * 5
            : 15 + Math.random() * 4
          : spec.special.cooldown;
        c.specialCooldown = specialCd;
        c.specialMaxCooldown = specialCd;
        c.specialActivationTimer = 0.85;
        const aiSpecialJitter = c.isAi
          ? (Math.random() - 0.5) *
            (room.aiDifficulty === 'easy' ? 0.5 : room.aiDifficulty === 'normal' ? 0.24 : 0.08)
          : 0;
        const specialAngle = c.rotY + aiSpecialJitter;

        if (spType === 'super_missile') {
          room.projectiles.push({
            id: crypto.randomUUID(),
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
          events.push({ kind: 'special', actorId: c.id, special: 'super_missile' });
        } else if (spType === 'thunder_blast') {
          events.push({ kind: 'explosion', x: c.x, y: c.y + 1, z: c.z, radius: 15 });
          for (const other of aliveList) {
            if (other.id === c.id) continue;
            const d = Math.hypot(other.x - c.x, other.z - c.z);
            if (d < 16 && !hasCoverBetween(c.x, c.y + 1.4, c.z, other.x, other.y + 1.2, other.z, arena, destroyedSet)) {
              const dmg = spec.special.damage * (1 - d / 17);
              const nx = (other.x - c.x) / Math.max(0.1, d);
              const nz = (other.z - c.z) / Math.max(0.1, d);
              other.vx += nx * 28;
              other.vz += nz * 28;
              this.applyDamage(room, other, dmg, c.id, events);
            }
          }
          events.push({ kind: 'special', actorId: c.id, special: 'thunder_blast' });
        } else if (spType === 'garuda_barrage') {
          for (let k = -2; k <= 2; k++) {
            const angle = specialAngle + k * 0.14;
            room.projectiles.push({
              id: crypto.randomUUID(),
              ownerId: c.id,
              kind: 'barrage',
              x: c.x + Math.sin(angle) * 2.6,
              y: c.y + 1.4,
              z: c.z + Math.cos(angle) * 2.6,
              vx: Math.sin(angle) * 78,
              vy: 0,
              vz: Math.cos(angle) * 78,
              rotY: angle,
              damage: spec.special.damage,
              radius: 0.95,
              ttl: 1.5,
            });
          }
          events.push({ kind: 'special', actorId: c.id, special: 'garuda_barrage' });
        } else if (spType === 'earthquake_attack') {
          events.push({ kind: 'explosion', x: c.x, y: c.y + 0.8, z: c.z, radius: 17 });
          for (const other of aliveList) {
            if (other.id === c.id) continue;
            const d = Math.hypot(other.x - c.x, other.z - c.z);
            if (d < 18 && !hasCoverBetween(c.x, c.y + 1.4, c.z, other.x, other.y + 1.2, other.z, arena, destroyedSet)) {
              const dmg = spec.special.damage * (1 - d / 19);
              const nx = (other.x - c.x) / Math.max(0.1, d);
              const nz = (other.z - c.z) / Math.max(0.1, d);
              other.y += 2.2;
              other.vx += nx * 26;
              other.vz += nz * 26;
              this.applyDamage(room, other, dmg, c.id, events);
            }
          }
          events.push({ kind: 'special', actorId: c.id, special: 'earthquake_attack' });
        } else if (spType === 'sonic_blast') {
          c.vx += Math.sin(c.rotY) * 20;
          c.vz += Math.cos(c.rotY) * 20;
          room.projectiles.push({
            id: crypto.randomUUID(),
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
          events.push({ kind: 'special', actorId: c.id, special: 'sonic_blast' });
        } else if (spType === 'storm_cannon') {
          room.projectiles.push({
            id: crypto.randomUUID(),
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
          events.push({ kind: 'special', actorId: c.id, special: 'storm_cannon' });
        }
      }
    }

    // Vehicle-to-vehicle ramming collisions
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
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
            const isHeavy = impact >= 14;
            const minBound = isHeavy ? 20 : 5;
            const maxBound = isHeavy ? 40 : 15;
            const baseColDmg = isHeavy
              ? Math.min(40, 20 + ((impact - 14) / 22) * 20)
              : 5 + ((impact - 3.2) / 10.8) * 10;
            const massRatioAB = Math.max(0.78, Math.min(1.25, specA.physics.mass / specB.physics.mass));
            const massRatioBA = Math.max(0.78, Math.min(1.25, specB.physics.mass / specA.physics.mass));
            const ramDmgToB = Math.max(
              minBound,
              Math.min(maxBound, baseColDmg * massRatioAB * (a.shieldTimer > 0 ? 1.35 : 1))
            );
            const ramDmgToA = Math.max(
              minBound,
              Math.min(maxBound, baseColDmg * massRatioBA * (b.shieldTimer > 0 ? 1.35 : 1))
            );
            a.vx -= nx * impact * 0.65;
            a.vz -= nz * impact * 0.65;
            b.vx += nx * impact * 0.65;
            b.vz += nz * impact * 0.65;
            this.applyDamage(room, b, ramDmgToB, a.id, events);
            this.applyDamage(room, a, ramDmgToA, b.id, events);
            events.push({ kind: 'ram', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
          }
        }
      }
    }

    // Update barrels & pickups
    for (const barrel of room.barrels) {
      if (!barrel.intact) {
        barrel.respawnTimer -= dt;
        if (barrel.respawnTimer <= 0) barrel.intact = true;
        continue;
      }
      const bY = getArenaTerrainHeight(arena.id, barrel.x, barrel.z);
      for (const c of aliveList) {
        if (
          Math.abs(c.y - bY) < 2.8 &&
          Math.hypot(c.x - barrel.x, c.z - barrel.z) < VEHICLES[c.vehicleId].physics.radius + 1.1
        ) {
          this.detonateBarrel(room, barrel, c.id, aliveList, events, destroyedSet);
          break;
        }
      }
    }

    for (const pk of room.pickups) {
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) pk.active = true;
        continue;
      }
      const pkY = pk.y ?? 0;
      for (const c of aliveList) {
        if (!c.alive || Math.abs(c.y - pkY) > 3.2) continue;
        if (Math.hypot(c.x - pk.x, c.z - pk.z) < VEHICLES[c.vehicleId].physics.radius + 1.65) {
          pk.active = false;
          pk.respawnTimer =
            pk.kind === 'weapon'
              ? 15 + Math.random() * 10
              : pk.kind === 'special'
              ? 45 + Math.random() * 30
              : 18 + Math.random() * 6;
          let acquiredWeapon: WeaponType | undefined;
          if (pk.kind === 'weapon') {
            const wType =
              pk.weaponType || WEAPON_KEYS[Math.floor(Math.random() * WEAPON_KEYS.length)];
            if (wType === 'missile' || wType === 'rocket_launcher') {
              c.missileWeapon = wType;
              c.missileAmmo = WEAPON_PICKUP_CATALOG[wType].ammo;
              c.missileMaxCooldown = WEAPON_PICKUP_CATALOG[wType].cooldown;
            } else {
              c.equippedWeapon = wType;
              c.weaponAmmo = WEAPON_PICKUP_CATALOG[wType].ammo;
              c.fireMaxCooldown = WEAPON_PICKUP_CATALOG[wType].cooldown;
            }
            acquiredWeapon = wType;
          } else if (pk.kind === 'special') {
            c.specialWeapon = VEHICLES[c.vehicleId].special.type;
            c.specialCharges = Math.min(2, c.specialCharges + 1);
            c.specialCharge = 1;
            c.specialMaxCooldown = VEHICLES[c.vehicleId].special.cooldown;
          } else if (pk.kind === 'repair') {
            c.hp = Math.min(c.maxHp, c.hp + 250);
            c.armor = Math.min(c.maxArmor, c.armor + 100);
          } else if (pk.kind === 'nitro') {
            c.nitro = 100;
          }
          events.push({
            kind: 'pickup',
            actorId: c.id,
            pickupKind: pk.kind,
            weaponType: acquiredWeapon,
          });
          break;
        }
      }
    }

    // Update deployed land mines
    const survivingMines: LandMineSnapshot[] = [];
    for (const mine of room.mines) {
      mine.ttl -= dt;
      if (mine.ttl <= 0) continue;
      mine.armTimer = Math.max(0, mine.armTimer - dt);

      let detonated = false;
      if (mine.armTimer <= 0) {
        for (const c of aliveList) {
          if (!c.alive || Math.abs(c.y - mine.y) > 2.6) continue;
          if (c.id === mine.ownerId && mine.ttl > 32) continue;
          const trigDist = VEHICLES[c.vehicleId].physics.radius + 1.35;
          if (Math.hypot(c.x - mine.x, c.z - mine.z) < trigDist) {
            detonated = true;
            events.push({ kind: 'explosion', x: mine.x, y: mine.y + 0.7, z: mine.z, radius: 12 });
            for (const victim of aliveList) {
              if (!victim.alive || Math.abs(victim.y - mine.y) > 3.5) continue;
              const d = Math.hypot(victim.x - mine.x, victim.z - mine.z);
              if (d < 10 && !hasCoverBetween(mine.x, mine.y + 0.8, mine.z, victim.x, victim.y + 1.2, victim.z, arena, destroyedSet)) {
                const dmg = 58 * (1 - d / 10.5);
                const nx = (victim.x - mine.x) / Math.max(0.1, d);
                const nz = (victim.z - mine.z) / Math.max(0.1, d);
                victim.y += 1.6;
                victim.vx += nx * 20;
                victim.vz += nz * 20;
                this.applyDamage(room, victim, dmg, mine.ownerId, events);
              }
            }
            break;
          }
        }
      }
      if (!detonated) {
        survivingMines.push(mine);
      }
    }
    room.mines = survivingMines;

    // Update projectiles
    const survivingProjectiles: ServerProjectile[] = [];
    for (const p of room.projectiles) {
      p.ttl -= dt;
      if (p.ttl <= 0) continue;
      if (p.kind === 'missile') {
        let bestEnemy: ServerCombatant | null = null;
        let bestD = 52;
        for (const c of aliveList) {
          if (!c.alive || c.id === p.ownerId) continue;
          const d = Math.hypot(c.x - p.x, c.z - p.z);
          if (
            d < bestD &&
            this.hasMissileLineOfSight(p.x, p.y, p.z, c.x, c.y, c.z, arena, destroyedSet)
          ) {
            bestD = d;
            bestEnemy = c;
          }
        }
        if (bestEnemy) {
          const desired = Math.atan2(bestEnemy.x - p.x, bestEnemy.z - p.z);
          const cur = Math.atan2(p.vx, p.vz);
          const owner = room.combatants.get(p.ownerId);
          const turnRate = owner?.isAi
            ? room.aiDifficulty === 'easy'
              ? 0.85
              : room.aiDifficulty === 'normal'
              ? 1.45
              : 2.05
            : 2.6;
          const turn = Math.max(-turnRate * dt, Math.min(turnRate * dt, normalizeAngle(desired - cur)));
          const spd = Math.hypot(p.vx, p.vz);
          const nextAng = cur + turn;
          p.vx = Math.sin(nextAng) * spd;
          p.vz = Math.cos(nextAng) * spd;
          p.rotY = nextAng;
          const dy = bestEnemy.y + 1.25 - p.y;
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
      } else {
        p.y = Math.max(terrainH + 0.55, nextY);
      }

      if (!hit) {
        for (const obs of arena.obstacles) {
          const dState = obs.destructible ? room.destructibles.find((d) => d.id === obs.id) : undefined;
          if (obs.destructible && dState && !dState.intact) continue;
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
            if (obs.destructible && dState) {
              dState.hp -= p.damage;
              if (dState.hp <= 0) {
                dState.intact = false;
                events.push({ kind: 'shatter', x: obs.x, z: obs.z });
              }
            }
            break;
          }
        }
      }

      if (!hit) {
        for (const barrel of room.barrels) {
          if (!barrel.intact) continue;
          const bY = getArenaTerrainHeight(arena.id, barrel.x, barrel.z);
          if (Math.abs(p.y - (bY + 1.0)) < 2.6 && Math.hypot(p.x - barrel.x, p.z - barrel.z) < 1.5 + p.radius) {
            hit = true;
            this.detonateBarrel(room, barrel, p.ownerId, aliveList, events, destroyedSet);
            break;
          }
        }
      }

      let directHitId: string | null = null;
      if (!hit) {
        for (const c of aliveList) {
          if (!c.alive || c.id === p.ownerId) continue;
          const rad = VEHICLES[c.vehicleId].physics.radius + p.radius;
          if (Math.hypot(p.x - c.x, p.z - c.z) < rad && Math.abs(p.y - (c.y + 1.2)) < 2.2) {
            hit = true;
            directHitId = c.id;
            this.applyDamage(room, c, p.damage, p.ownerId, events);
            events.push({ kind: 'impact', x: p.x, y: p.y, z: p.z, projectileKind: p.kind });
            break;
          }
        }
      }

      if (hit) {
        if (p.kind === 'storm_shell' || p.kind === 'super_missile') {
          const splashRadius = p.kind === 'storm_shell' ? 9.5 : 6.5;
          events.push({ kind: 'explosion', x: p.x, y: p.y, z: p.z, radius: splashRadius + 2 });
          for (const other of aliveList) {
            if (!other.alive || other.id === p.ownerId || other.id === directHitId) continue;
            const d = Math.hypot(other.x - p.x, other.z - p.z);
            if (d < splashRadius && !hasCoverBetween(p.x, p.y, p.z, other.x, other.y + 1.2, other.z, arena, destroyedSet)) {
              this.applyDamage(room, other, p.damage * 0.55 * (1 - d / (splashRadius + 1)), p.ownerId, events);
            }
          }
        } else if (p.kind === 'rocket' || p.kind === 'missile' || p.kind === 'barrage') {
          events.push({ kind: 'explosion', x: p.x, y: p.y, z: p.z, radius: 6 });
        }
      } else {
        survivingProjectiles.push(p);
      }
    }
    room.projectiles = survivingProjectiles;

    // Broadcast snapshot
    const statePayload = {
      type: 'match:state',
      elapsedSec: room.elapsedSec,
      combatants: Array.from(room.combatants.values()),
      projectiles: room.projectiles,
      mines: room.mines,
      barrels: room.barrels,
      pickups: room.pickups,
      destructibles: room.destructibles.map((d) => ({ id: d.id, intact: d.intact })),
      events,
    };
    for (const m of room.members.values()) {
      this.send(m.ws, statePayload);
    }

    // Rule 10: Check Last Car Standing
    const remaining = Array.from(room.combatants.values()).filter((c) => c.alive);
    if (remaining.length <= 1) {
      this.finishMatch(room, remaining[0] || null);
    }
  }

  private spawnServerWeaponShot(
    room: GameRoom,
    c: ServerCombatant,
    activeWeapon: WeaponType,
    spec: (typeof VEHICLES)[VehicleId],
    arena: ArenaSpec,
    events: Array<Record<string, unknown>>
  ): void {
    const wCat = WEAPON_PICKUP_CATALOG[activeWeapon];
    if (activeWeapon === 'land_mine') {
      room.mines.push({
        id: crypto.randomUUID(),
        ownerId: c.id,
        x: c.x - Math.sin(c.rotY) * (spec.physics.radius + 1.1),
        y: c.y,
        z: c.z - Math.cos(c.rotY) * (spec.physics.radius + 1.1),
        armTimer: 0.55,
        ttl: 34,
      });
    } else {
      const aiAimError = c.isAi
        ? (Math.random() - 0.5) *
          (room.aiDifficulty === 'easy' ? 0.52 : room.aiDifficulty === 'normal' ? 0.24 : 0.08)
        : 0;
      for (let b = 0; b < wCat.burstCount; b++) {
        const offsetAngle = (Math.random() - 0.5) * wCat.spread;
        const sideOffset = wCat.burstCount > 1 ? (b === 0 ? -0.55 : 0.55) : 0;
        const angle = c.rotY + aiAimError + offsetAngle;
        const kind =
          activeWeapon === 'rocket_launcher'
            ? 'rocket'
            : activeWeapon === 'missile'
            ? 'missile'
            : activeWeapon === 'energy_cannon'
            ? 'energy_bolt'
            : 'bullet';
        const slopeVy = arenaHasTerrain(arena.id)
          ? Math.max(
              -16,
              Math.min(16, getArenaForwardSlope(arena.id, c.x, c.z, angle) * wCat.projectileSpeed * 0.72)
            )
          : 0;
        room.projectiles.push({
          id: crypto.randomUUID(),
          ownerId: c.id,
          kind,
          x: c.x + Math.sin(c.rotY) * 2.5 + Math.cos(c.rotY) * sideOffset,
          y: c.y + 1.35,
          z: c.z + Math.cos(c.rotY) * 2.5 - Math.sin(c.rotY) * sideOffset,
          vx: Math.sin(angle) * wCat.projectileSpeed + c.vx * 0.25,
          vy: slopeVy,
          vz: Math.cos(angle) * wCat.projectileSpeed + c.vz * 0.25,
          rotY: angle,
          damage: wCat.damage,
          radius: kind === 'bullet' ? 0.55 : 0.9,
          ttl: kind === 'missile' ? 2.2 : 1.75,
        });
      }
    }
    events.push({ kind: 'fire', actorId: c.id, weapon: activeWeapon });
  }

  private detonateBarrel(
    room: GameRoom,
    barrel: BarrelState,
    attackerId: string,
    aliveList: ServerCombatant[],
    events: Array<Record<string, unknown>>,
    destroyedSet: Set<string>
  ): void {
    barrel.intact = false;
    barrel.respawnTimer = 18;
    const arena = ARENAS[room.arenaId];
    const bY = getArenaTerrainHeight(room.arenaId, barrel.x, barrel.z);
    events.push({ kind: 'explosion', x: barrel.x, y: bY + 1, z: barrel.z, radius: 13 });
    for (const c of aliveList) {
      if (!c.alive || Math.abs(c.y - (bY + 1.0)) > 4.0) continue;
      const d = Math.hypot(c.x - barrel.x, c.z - barrel.z);
      if (d < 13 && !hasCoverBetween(barrel.x, bY + 1.1, barrel.z, c.x, c.y + 1.2, c.z, arena, destroyedSet)) {
        const dmg = 65 * (1 - d / 14);
        this.applyDamage(room, c, dmg, attackerId, events);
      }
    }
  }

  private applyDamage(
    room: GameRoom,
    target: ServerCombatant,
    rawAmount: number,
    attackerId: string,
    events: Array<Record<string, unknown>>
  ): void {
    if (!target.alive) return;
    const attacker = room.combatants.get(attackerId);
    let diffScale = 1.0;
    if (attacker?.isAi && target.isAi) {
      diffScale = room.aiDifficulty === 'easy' ? 0.38 : room.aiDifficulty === 'normal' ? 0.68 : 0.92;
    } else if (attacker?.isAi && !target.isAi) {
      diffScale = room.aiDifficulty === 'easy' ? 0.65 : room.aiDifficulty === 'normal' ? 0.85 : 1.0;
    }
    const scaledRaw = rawAmount * diffScale;
    const dmg = target.shieldTimer > 0 ? scaledRaw * 0.25 : scaledRaw;
    target.hitFlash = 1;

    if (target.armor > 0) {
      const absorbed = Math.min(target.armor, dmg * 0.65);
      target.armor -= absorbed;
      target.hp -= dmg - absorbed;
    } else {
      target.hp -= dmg;
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      room.eliminationOrder.push(target.id);
      if (attacker && attacker.id !== target.id) {
        attacker.eliminations += 1;
      }
      events.push({
        kind: 'kill',
        victimId: target.id,
        victimName: target.name,
        killerId: attackerId,
        killerName: attacker ? attacker.name : 'Arena',
        x: target.x,
        z: target.z,
      });
    }
  }

  private hasMissileLineOfSight(
    px: number,
    py: number,
    pz: number,
    tx: number,
    ty: number,
    tz: number,
    arena: ArenaSpec,
    destroyedSet: Set<string>
  ): boolean {
    return !hasCoverBetween(px, py, pz, tx, ty + 1.2, tz, arena, destroyedSet);
  }

  private finishMatch(room: GameRoom, winner: ServerCombatant | null): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = undefined;
    }
    room.status = 'finished';

    const all = Array.from(room.combatants.values());
    const total = all.length;

    if (winner) {
      winner.placement = 1;
    }
    let rank = total;
    for (const elimId of room.eliminationOrder) {
      const c = room.combatants.get(elimId);
      if (c && c.placement === 0) {
        c.placement = rank--;
      }
    }
    for (const c of all) {
      if (c.placement === 0) c.placement = 1;
    }

    const humanCount = all.filter((c) => !c.isAi).length;
    const aiCount = all.filter((c) => c.isAi).length;

    const record: MatchRecord = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      arenaId: room.arenaId,
      mode: humanCount > 1 ? 'multiplayer_ffa' : 'solo_ai',
      aiDifficulty: humanCount <= 1 ? room.aiDifficulty : undefined,
      winnerName: winner ? winner.name : 'Seri',
      winnerAbsen: winner?.nomorAbsen,
      winnerVehicleId: winner ? winner.vehicleId : 'kijang_tempur',
      winnerEliminations: winner ? winner.eliminations : 0,
      playerCount: humanCount,
      aiCount,
      durationSec: Math.round(room.elapsedSec),
      participants: all.map((c) => ({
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

    recordMatchResult(record);

    const endMsg = {
      type: 'match:finished',
      record,
      combatants: all,
    };
    for (const m of room.members.values()) {
      this.send(m.ws, endMsg);
    }

    // Reset room back to waiting after match finishes
    room.status = 'waiting';
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}
