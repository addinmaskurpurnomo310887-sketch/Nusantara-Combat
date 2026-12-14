export type VehicleId =
  | 'kijang_tempur'
  | 'angkot_thunder'
  | 'pikap_garuda'
  | 'jeep_rimba'
  | 'sedan_pantura'
  | 'truk_badai';

export type ArenaId =
  | 'kampung_nusantara'
  | 'kota_metropolitan'
  | 'pegunungan_lawu'
  | 'pelabuhan_nusantara'
  | 'pantura_racing_war'
  | 'sunda_kelapa'
  | 'kampung_merapi'
  | 'alun_alun';

export type WeaponType =
  | 'rocket_launcher'
  | 'missile'
  | 'machine_gun'
  | 'land_mine'
  | 'energy_cannon';

export type SpecialWeaponType =
  | 'super_missile'
  | 'thunder_blast'
  | 'garuda_barrage'
  | 'earthquake_attack'
  | 'sonic_blast'
  | 'storm_cannon';

export type PickupKind = 'weapon' | 'special' | 'repair' | 'nitro';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  nickname: string;
  originTag: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  secondaryColor: string;
  stats: {
    speed: number;
    durability: number;
    acceleration: number;
    agility: number;
  };
  physics: {
    maxSpeed: number;
    accel: number;
    reverseSpeed: number;
    turnRate: number;
    driftFactor: number;
    mass: number;
    radius: number;
    maxHp: number;
    maxArmor: number;
  };
  special: {
    type: SpecialWeaponType;
    name: string;
    description: string;
    cooldown: number;
    damage: number;
  };
}

export interface ArenaObstacle {
  id: string;
  kind:
    | 'container'
    | 'rock'
    | 'pendopo'
    | 'barrier'
    | 'pillar'
    | 'rumah_kampung'
    | 'warung'
    | 'pos_ronda'
    | 'gudang'
    | 'gedung_kantor'
    | 'pertokoan'
    | 'spbu'
    | 'terminal'
    | 'pos_parkir'
    | 'tebing'
    | 'perkebunan'
    | 'pos_wisata'
    | 'batu_gunung'
    | 'container_stack'
    | 'gudang_pelabuhan'
    | 'kendaraan_industri'
    | 'derek_pelabuhan'
    | 'pabrik_industri'
    | 'truk_pantura'
    | 'pos_perlintasan'
    | 'pohon_besar'
    | 'bukit'
    | 'dinding'
    | 'destructible_fence'
    | 'destructible_crate'
    | 'destructible_hay'
    | 'destructible_roadblock'
    | 'destructible_kiosk';
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY?: number;
  color?: string;
  label?: string;
  destructible?: boolean;
  maxHp?: number;
}

export interface ArenaBridge {
  id: string;
  x: number;
  z: number;
  length: number; // Span along X
  width: number;  // Width along Z
  deckHeight: number;
}

export interface ArenaRamp {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  rotationY: number;
}

export interface ArenaBarrelSpawn {
  id: string;
  x: number;
  z: number;
}

export interface ArenaPickupSpawn {
  id: string;
  kind: PickupKind;
  x: number;
  y?: number;
  z: number;
  weaponType?: WeaponType;
}

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  regionLabel: string;
  description: string;
  radius: number;
  skyColor: string;
  fogColor: string;
  groundColor: string;
  accentColor: string;
  obstacles: ArenaObstacle[];
  ramps: ArenaRamp[];
  bridges?: ArenaBridge[];
  riverX?: number;
  riverWidth?: number;
  barrels: ArenaBarrelSpawn[];
  pickups: ArenaPickupSpawn[];
  spawnPoints: Array<{ x: number; z: number; rotY: number }>;
}

export interface StudentSession {
  id: string;
  namaLengkap: string;
  nomorAbsen: string;
}

export interface StudentRecord {
  id: string;
  namaLengkap: string;
  nomorAbsen: string;
  matchesPlayed: number;
  wins: number;
  eliminations: number;
  lastVehicleId?: VehicleId;
  lastArenaId?: ArenaId;
  lastSeenAt: string;
}

export interface MatchParticipantResult {
  name: string;
  nomorAbsen?: string;
  vehicleId: VehicleId;
  isAi: boolean;
  eliminations: number;
  survivedSec: number;
  placement: number;
  defeated: boolean;
}

export type AiDifficulty = 'easy' | 'normal' | 'hard';

export type GameMode = 'solo_ai' | 'multiplayer_ffa' | 'exploration';

export type ExplorationAiOption = 'none' | 'passive_ai';

export type CameraAngleMode = 'chase' | 'far' | 'hood' | 'side' | 'top';

export interface MatchRecord {
  id: string;
  timestamp: string;
  arenaId: ArenaId;
  mode: 'solo_ai' | 'multiplayer_ffa';
  aiDifficulty?: AiDifficulty;
  winnerName: string;
  winnerAbsen?: string;
  winnerVehicleId: VehicleId;
  winnerEliminations?: number;
  playerCount: number;
  aiCount: number;
  durationSec: number;
  participants: MatchParticipantResult[];
}

export interface CombatInput {
  throttle: number;
  steer: number;
  firePrimary: boolean;
  fireMissile?: boolean;
  fireSpecial: boolean;
  nitro: boolean;
  handbrake: boolean;
}

export interface CombatantSnapshot {
  id: string;
  name: string;
  nomorAbsen?: string;
  vehicleId: VehicleId;
  isAi: boolean;
  x: number;
  y: number;
  z: number;
  rotY: number;
  vx: number;
  vz: number;
  speed: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  nitro: number;
  equippedWeapon: WeaponType | null;
  weaponAmmo: number;
  missileWeapon?: 'missile' | 'rocket_launcher' | null;
  missileAmmo?: number;
  fireCooldown?: number;
  fireMaxCooldown?: number;
  missileCooldown?: number;
  missileMaxCooldown?: number;
  specialWeapon: SpecialWeaponType | null;
  specialCharges: number;
  specialCharge: number; // 0..1 visual readiness
  specialCooldown: number;
  specialMaxCooldown: number;
  specialActivationTimer: number;
  shieldTimer: number;
  alive: boolean;
  eliminations: number;
  survivedSec: number;
  hitFlash: number;
}

export interface ProjectileSnapshot {
  id: string;
  ownerId: string;
  kind:
    | 'bullet'
    | 'rocket'
    | 'missile'
    | 'energy_bolt'
    | 'super_missile'
    | 'barrage'
    | 'sonic'
    | 'storm_shell';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  damage: number;
  radius: number;
}

export interface LandMineSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  armTimer: number;
  ttl: number;
}

export interface BarrelState {
  id: string;
  x: number;
  z: number;
  intact: boolean;
  respawnTimer: number;
}

export interface DestructibleState {
  id: string;
  intact: boolean;
  hp: number;
  maxHp: number;
}

export interface PickupState {
  id: string;
  kind: PickupKind;
  weaponType?: WeaponType;
  x: number;
  y?: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  arenaId: ArenaId;
  status: 'waiting' | 'playing' | 'finished';
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

export interface RoomMember {
  id: string;
  namaLengkap: string;
  nomorAbsen: string;
  vehicleId: VehicleId;
  ready: boolean;
  isHost: boolean;
}

export interface KillFeedItem {
  id: string;
  text: string;
  timestamp: number;
  isHighlight?: boolean;
}

export interface TeacherDashboardData {
  stats: {
    totalStudents: number;
    totalMatches: number;
    multiplayerMatches: number;
    soloMatches: number;
    activeRooms: number;
    topArena: string;
  };
  students: StudentRecord[];
  matches: MatchRecord[];
  rooms: RoomSummary[];
  hasCustomLogo: boolean;
}
