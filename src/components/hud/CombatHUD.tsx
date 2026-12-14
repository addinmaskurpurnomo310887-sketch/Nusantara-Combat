import React, { useEffect, useState } from 'react';
import {
  Pause,
  Play,
  Volume2,
  VolumeX,
  Gamepad2,
  Trophy,
  Skull,
  RotateCcw,
  Home,
  Sparkles,
  Clock,
  Crosshair,
  Rocket,
  Shield,
  AlertTriangle,
  Compass,
  Camera,
  Map as MapIcon,
  Wrench,
  SlidersHorizontal,
  ChevronLeft,
} from 'lucide-react';
import {
  ArenaId,
  CameraAngleMode,
  CombatantSnapshot,
  ExplorationAiOption,
  GameMode,
  MatchRecord,
  VehicleId,
  WeaponType,
} from '../../types/game';
import { ARENAS, WEAPON_PICKUP_CATALOG } from '../../data/arenas';
import { VEHICLES } from '../../data/vehicles';
import { HudStateSnapshot } from '../../game/combat/CombatEngine';
import { SchoolLogo } from '../common/SchoolLogo';

export const WeaponHudIcon: React.FC<{ weapon: WeaponType | null; className?: string }> = ({
  weapon,
  className = 'h-6 w-6',
}) => {
  if (!weapon) {
    return (
      <svg viewBox="0 0 32 32" className={className} fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="16" cy="16" r="10" strokeDasharray="3 3" opacity="0.5" />
        <path d="M11 21L21 11" opacity="0.6" />
      </svg>
    );
  }
  switch (weapon) {
    case 'rocket_launcher':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="12" width="19" height="8" rx="2" fill="#f97316" />
          <path d="M23 11L29 16L23 21V11Z" fill="#fde047" />
          <rect x="2" y="13" width="3" height="6" rx="1" fill="#475569" />
          <path d="M10 20V25M15 20V24" stroke="#cbd5e1" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'missile':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <path d="M5 19L19 7L26 6L25 13L13 27L11 21L5 19Z" fill="#ef4444" />
          <path d="M19 7L26 6L25 13L19 7Z" fill="#fef08a" />
          <path d="M7 13L11 11L13 15" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
          <circle cx="6" cy="26" r="2.2" fill="#fb923c" />
        </svg>
      );
    case 'machine_gun':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="13" width="12" height="7" rx="1.5" fill="#94a3b8" />
          <rect x="16" y="13.5" width="13" height="2" rx="1" fill="#e2e8f0" />
          <rect x="16" y="17" width="13" height="2" rx="1" fill="#cbd5e1" />
          <rect x="8" y="20" width="4" height="6" rx="1" fill="#f59e0b" />
          <circle cx="30" cy="14.5" r="1.5" fill="#fde047" />
        </svg>
      );
    case 'land_mine':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <ellipse cx="16" cy="20" rx="11" ry="5.5" fill="#475569" stroke="#94a3b8" strokeWidth="1.5" />
          <ellipse cx="16" cy="17.5" rx="7" ry="3.2" fill="#334155" />
          <circle cx="16" cy="16.5" r="2.5" fill="#ef4444" />
          <path d="M9 11L11 14M23 11L21 14M16 9V12" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'energy_cannon':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="11" width="14" height="10" rx="2" fill="#1e293b" stroke="#22d3ee" strokeWidth="1.8" />
          <rect x="18" y="12" width="10" height="2.5" rx="1" fill="#67e8f9" />
          <rect x="18" y="17.5" width="10" height="2.5" rx="1" fill="#67e8f9" />
          <circle cx="11" cy="16" r="3" fill="#22d3ee" />
          <circle cx="29" cy="16" r="2.2" fill="#a5f3fc" />
        </svg>
      );
  }
};

const CAMERA_ANGLES: Array<{ id: CameraAngleMode; label: string }> = [
  { id: 'chase', label: 'Normal' },
  { id: 'far', label: 'Luas' },
  { id: 'hood', label: 'Kap' },
  { id: 'side', label: 'Samping' },
  { id: 'top', label: 'Atas' },
];

interface CombatHUDProps {
  arenaId: ArenaId;
  vehicleId: VehicleId;
  mode: GameMode;
  explorationAi?: ExplorationAiOption;
  cameraMode?: CameraAngleMode;
  hud: HudStateSnapshot;
  muted: boolean;
  volume?: number;
  steerSensitivity?: number;
  showTouch: boolean;
  paused: boolean;
  matchResult: { record: MatchRecord; combatants: CombatantSnapshot[] } | null;
  localPlayerId: string;
  onChangeCameraMode?: (mode: CameraAngleMode) => void;
  onChangeVolume?: (volume: number) => void;
  onChangeSteerSensitivity?: (sensitivity: number) => void;
  onSwitchArena?: () => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onTogglePause: () => void;
  onExitToGarage: () => void;
  onBackToMenu: () => void;
  onPlayAgain: () => void;
  playAgainLabel?: string;
}

function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const CombatHUD: React.FC<CombatHUDProps> = ({
  arenaId,
  vehicleId,
  mode,
  explorationAi = 'none',
  cameraMode = 'chase',
  hud,
  muted,
  volume = 0.7,
  steerSensitivity = 1.0,
  showTouch,
  paused,
  matchResult,
  localPlayerId,
  onChangeCameraMode,
  onChangeVolume,
  onChangeSteerSensitivity,
  onSwitchArena,
  onToggleMute,
  onToggleTouch,
  onTogglePause,
  onExitToGarage,
  onBackToMenu,
  onPlayAgain,
  playAgainLabel = 'Main Kembali',
}) => {
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    if (!paused) {
      setShowSettings(false);
    }
  }, [paused]);

  const isExploration = mode === 'exploration';
  const activeCameraMode = hud.cameraMode ?? cameraMode;
  const player = hud.player;
  const arena = ARENAS[arenaId];
  const vehicle = VEHICLES[vehicleId] || VEHICLES.kijang_tempur;
  const hpRatio = player ? Math.max(0, player.hp / Math.max(1, player.maxHp)) : 0;
  const hpPct = Math.round(hpRatio * 100);
  const damageStage =
    hpRatio <= 0
      ? { label: 'MELEDAK', textClass: 'text-rose-400', barClass: 'bg-rose-600' }
      : hpRatio < 0.2
      ? { label: 'KRITIS · ASAP TEBAL', textClass: 'text-rose-400', barClass: 'bg-rose-500' }
      : hpRatio < 0.4
      ? { label: 'RUSAK · BERASAP', textClass: 'text-orange-400', barClass: 'bg-orange-500' }
      : hpRatio < 0.7
      ? { label: 'GORESAN RINGAN', textClass: 'text-amber-300', barClass: 'bg-amber-400' }
      : { label: 'KONDISI NORMAL', textClass: 'text-emerald-400', barClass: 'bg-emerald-500' };
  const armorPct = player
    ? Math.max(0, Math.round((player.armor / Math.max(1, player.maxArmor)) * 100))
    : 0;
  const nitroPct = player ? Math.round(player.nitro) : 0;
  const kmh = player ? Math.round(player.speed * 3.2) : 0;

  // Remaining opponents (excluding self if alive)
  const opponentsAlive = Math.max(0, hud.aliveCount - (player?.alive ? 1 : 0));

  // Primary Weapon + Cooldown
  const primaryWeaponId =
    player?.equippedWeapon && player.weaponAmmo > 0 ? player.equippedWeapon : null;
  const primaryWeaponInfo = primaryWeaponId ? WEAPON_PICKUP_CATALOG[primaryWeaponId] : null;
  const primaryCd = Math.max(0, player?.fireCooldown ?? 0);
  const primaryMaxCd = Math.max(0.1, player?.fireMaxCooldown || primaryWeaponInfo?.cooldown || 0.5);
  const primaryReadyPct = primaryWeaponId
    ? primaryCd <= 0.03
      ? 100
      : Math.max(8, Math.round(((primaryMaxCd - primaryCd) / primaryMaxCd) * 100))
    : 0;

  // Missile / Rocket Weapon + Cooldown
  const missileWeaponId =
    player?.missileWeapon && (player.missileAmmo ?? 0) > 0 ? player.missileWeapon : null;
  const missileWeaponInfo = missileWeaponId ? WEAPON_PICKUP_CATALOG[missileWeaponId] : null;
  const missileCd = Math.max(0, player?.missileCooldown ?? 0);
  const missileMaxCd = Math.max(0.1, player?.missileMaxCooldown || missileWeaponInfo?.cooldown || 1.2);
  const missileReadyPct = missileWeaponId
    ? missileCd <= 0.03
      ? 100
      : Math.max(8, Math.round(((missileMaxCd - missileCd) / missileMaxCd) * 100))
    : 0;

  // Special Weapon + Cooldown
  const specialCharges = player?.specialCharges ?? 0;
  const hasSpecial = specialCharges > 0;
  const specialCooldown = Math.max(0, player?.specialCooldown ?? 0);
  const specialMaxCooldown = Math.max(1, player?.specialMaxCooldown || vehicle.special.cooldown);
  const specialReady = hasSpecial && specialCooldown <= 0.05;
  const specialCooldownPct = hasSpecial
    ? specialReady
      ? 100
      : Math.max(5, Math.min(98, Math.round(((specialMaxCooldown - specialCooldown) / specialMaxCooldown) * 100)))
    : 0;

  const sortedParticipants = matchResult
    ? [...matchResult.record.participants].sort((a, b) => a.placement - b.placement)
    : [];
  const winnerParticipant = sortedParticipants.find((p) => p.placement === 1) || null;
  const defeatedParticipants = sortedParticipants.filter((p) => p.placement !== 1);

  const isVictory =
    matchResult &&
    matchResult.record.participants.some(
      (p) => !p.isAi && p.placement === 1 && p.name === player?.name
    );

  return (
    <>
      {/* Low-occlusion Mobile-First HUD Overlay (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2 sm:p-3.5">
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Exploration Telemetry OR Battle Status */}
          <div className="flex flex-col gap-1.5">
            {isExploration ? (
              <div className="w-56 rounded-xl border border-emerald-500/45 bg-[#0b1120]/92 p-2.5 shadow-lg sm:w-64">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span className="truncate text-[11px] font-black tracking-wide text-emerald-300 uppercase">
                      {vehicle.name}
                    </span>
                  </div>
                  <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[8px] font-black text-emerald-200 uppercase">
                    KEBAL · FREE ROAM
                  </span>
                </div>

                {/* Large Speedometer */}
                <div className="mt-1.5 flex items-baseline justify-between rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5">
                  <span className="text-[9px] font-bold tracking-wider text-slate-400 uppercase">
                    KECEPATAN
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span className="font-mono text-2xl leading-none font-black text-amber-400 tabular-nums">
                      {kmh}
                    </span>
                    <span className="text-[10px] font-black text-slate-300 uppercase">KM/H</span>
                  </div>
                </div>

                {/* Nitro Bar + Arena Info */}
                <div className="mt-1.5">
                  <div className="flex justify-between text-[8px] font-bold text-sky-400 uppercase">
                    <span>Turbo Nitro</span>
                    <span className="font-mono tabular-nums">{nitroPct}%</span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-sky-400" style={{ width: `${nitroPct}%` }} />
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[9px] font-bold text-slate-300">
                  <span className="truncate">{player?.name || vehicle.name}</span>
                  <span className="shrink-0 text-amber-300">
                    {explorationAi === 'passive_ai' ? 'AI Pasif Aktif' : 'Solo Tanpa AI'}
                  </span>
                </div>
              </div>
            ) : (
            <div className="w-56 rounded-xl border border-slate-700/90 bg-[#0b1120]/90 p-2 shadow-lg sm:w-68 sm:p-2.5">
              {/* Player Identity + Attendance Number + Speed */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[11px] font-black tracking-wide text-amber-400 uppercase">
                    {player?.name || vehicle.name}
                  </span>
                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-amber-200">
                    Absen #{player?.nomorAbsen || '-'}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] font-black text-white tabular-nums">
                  {kmh} KM/H
                </span>
              </div>

              {/* Health Bar & Damage Warning Stage */}
              <div className="mt-1.5">
                <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-slate-300">
                  <span className={`flex items-center gap-1 truncate uppercase ${damageStage.textClass}`}>
                    {hpRatio < 0.2 && hpRatio > 0 && <AlertTriangle className="h-2.5 w-2.5 shrink-0" />}
                    <span>{damageStage.label}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-white tabular-nums">
                    {player ? Math.ceil(player.hp) : 0}/{player ? player.maxHp : 1000} ({hpPct}%)
                  </span>
                </div>
                <div className="mt-0.5 h-2.5 w-full overflow-hidden rounded-full border border-slate-700/70 bg-slate-900">
                  <div
                    className={`h-full transition-all duration-100 ${damageStage.barClass}`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>

              {/* Armor & Nitro Bars */}
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[8px] font-bold uppercase">
                <div>
                  <div className="flex justify-between text-slate-400">
                    <span className="flex items-center gap-0.5">
                      <Shield className="h-2.5 w-2.5" /> Armor
                    </span>
                    <span className="font-mono tabular-nums">{armorPct}%</span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-slate-300" style={{ width: `${armorPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-sky-400">
                    <span>Nitro</span>
                    <span className="font-mono tabular-nums">{nitroPct}%</span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-sky-400" style={{ width: `${nitroPct}%` }} />
                  </div>
                </div>
              </div>

              {/* Dual Weapon Slots + Cooldown Bars (Senjata Utama & Rudal) */}
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {/* Primary Slot */}
                <div
                  className="flex items-center gap-1.5 rounded-lg border bg-slate-900/95 px-1.5 py-1"
                  style={{
                    borderColor: primaryWeaponInfo ? `${primaryWeaponInfo.accentHex}70` : '#1e293b',
                  }}
                >
                  <div
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-950"
                    style={{
                      color: primaryWeaponInfo ? primaryWeaponInfo.accentHex : '#475569',
                    }}
                  >
                    <WeaponHudIcon weapon={primaryWeaponId} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 text-[8px] font-black uppercase">
                      <span className="truncate text-slate-200">
                        {primaryWeaponInfo ? primaryWeaponInfo.name.split(' ')[0] : 'KOSONG'}
                      </span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {primaryWeaponInfo ? player?.weaponAmmo ?? 0 : '0'}
                      </span>
                    </div>
                    <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-rose-400 transition-all duration-75"
                        style={{ width: `${primaryReadyPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Missile / Rocket Slot */}
                <div
                  className="flex items-center gap-1.5 rounded-lg border bg-slate-900/95 px-1.5 py-1"
                  style={{
                    borderColor: missileWeaponInfo ? `${missileWeaponInfo.accentHex}70` : '#1e293b',
                  }}
                >
                  <div
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-950"
                    style={{
                      color: missileWeaponInfo ? missileWeaponInfo.accentHex : '#475569',
                    }}
                  >
                    {missileWeaponId ? (
                      <WeaponHudIcon weapon={missileWeaponId} className="h-4 w-4" />
                    ) : (
                      <Rocket className="h-3.5 w-3.5 text-slate-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 text-[8px] font-black uppercase">
                      <span className="truncate text-slate-200">
                        {missileWeaponInfo ? (missileWeaponId === 'missile' ? 'RUDAL' : 'ROKET') : 'RUDAL'}
                      </span>
                      <span className="font-mono text-sky-300 tabular-nums">
                        {missileWeaponInfo ? player?.missileAmmo ?? 0 : '0'}
                      </span>
                    </div>
                    <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-sky-400 transition-all duration-75"
                        style={{ width: `${missileReadyPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Special Ability Readiness + Cooldown Bar */}
              <div
                className={`mt-1.5 rounded-md border px-2 py-1 text-[8px] font-bold ${
                  specialReady
                    ? 'border-emerald-500/60 bg-emerald-950/70 text-emerald-200'
                    : hasSpecial
                    ? 'border-amber-500/40 bg-amber-950/50 text-amber-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 truncate uppercase">
                    <Sparkles className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{vehicle.special.name}</span>
                  </span>
                  <span className="shrink-0 font-mono uppercase tabular-nums">
                    {specialReady
                      ? `SIAP x${specialCharges}`
                      : hasSpecial
                      ? `CD ${specialCooldown.toFixed(1)}D`
                      : 'CARI PALUHOMBO'}
                  </span>
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all duration-100 ${
                      specialReady ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${specialCooldownPct}%` }}
                  />
                </div>
              </div>
            </div>
            )}

            {/* Live Scoreboard — Battle Mode only */}
            {!isExploration && hud.scoreboard.length > 0 && (
              <div className="hidden w-56 rounded-xl border border-slate-700/80 bg-[#0b1120]/85 p-2 shadow-lg lg:block lg:w-68">
                <div className="mb-1 flex items-center justify-between text-[9px] font-black tracking-wider text-slate-400 uppercase">
                  <span>Papan Skor</span>
                  <span>Elim / HP</span>
                </div>
                <div className="space-y-1">
                  {hud.scoreboard.slice(0, 5).map((entry) => {
                    const isSelf = entry.id === localPlayerId;
                    const entryHpPct = Math.max(0, Math.round((entry.hp / Math.max(1, entry.maxHp)) * 100));
                    return (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between gap-1.5 rounded px-1.5 py-0.5 text-[10px] ${
                          !entry.alive
                            ? 'opacity-45'
                            : isSelf
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'text-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1 truncate font-bold">
                          {entry.name}
                          {entry.nomorAbsen ? (
                            <span className="ml-1 text-[9px] text-slate-400">#{entry.nomorAbsen}</span>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-[9px] font-bold text-rose-400 tabular-nums">
                            {entry.eliminations}K
                          </span>
                          {entry.alive ? (
                            <div className="h-1.5 w-10 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className={`h-full ${
                                  entryHpPct > 50 ? 'bg-emerald-500' : entryHpPct > 25 ? 'bg-amber-500' : 'bg-rose-500'
                                }`}
                                style={{ width: `${entryHpPct}%` }}
                              />
                            </div>
                          ) : (
                            <span className="text-[9px] font-black text-rose-500 uppercase">Kalah</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Arena Name + Camera Angle Switcher (Exploration) OR Battle Counters */}
          <div className="flex flex-col items-center gap-1">
            {isExploration ? (
              <div className="pointer-events-auto flex flex-col items-center gap-1">
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/45 bg-[#0b1120]/92 px-3 py-1 shadow-lg">
                  <div className="text-center">
                    <div className="text-[8px] font-black tracking-widest text-emerald-400 uppercase">
                      MODE EKSPLORASI · {arena.regionLabel}
                    </div>
                    <div className="text-xs font-black tracking-wide text-white uppercase sm:text-sm">
                      {arena.name}
                    </div>
                  </div>
                </div>

                {/* Multi-Camera Switcher */}
                <div className="flex items-center gap-1 rounded-xl border border-slate-700/90 bg-[#0b1120]/90 p-1 shadow-lg">
                  <Camera className="ml-1 h-3 w-3 shrink-0 text-amber-400" />
                  {CAMERA_ANGLES.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onChangeCameraMode?.(cam.id)}
                      className={`rounded-lg px-2 py-0.5 text-[9px] font-black whitespace-nowrap uppercase transition ${
                        activeCameraMode === cam.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/90 bg-[#0b1120]/90 px-3 py-1 shadow-lg sm:gap-3 sm:px-3.5 sm:py-1.5">
                <div className="text-center">
                  <div className="text-[8px] font-bold tracking-widest text-slate-400 uppercase sm:text-[9px]">
                    LAWAN TERSISA
                  </div>
                  <div className="font-mono text-xs font-black text-amber-400 tabular-nums sm:text-sm">
                    {opponentsAlive}{' '}
                    <span className="text-[10px] text-slate-400">
                      ({hud.aliveCount}/{hud.totalCount})
                    </span>
                  </div>
                </div>
                <div className="h-5 w-px bg-slate-700" />
                <div className="text-center">
                  <div className="flex items-center justify-center gap-1 text-[8px] font-bold tracking-widest text-slate-400 uppercase sm:text-[9px]">
                    <Clock className="h-2.5 w-2.5" />
                    <span>WAKTU</span>
                  </div>
                  <div className="font-mono text-xs font-black text-white tabular-nums sm:text-sm">
                    {formatDuration(hud.elapsedSec)}
                  </div>
                </div>
                <div className="h-5 w-px bg-slate-700" />
                <div className="text-center">
                  <div className="flex items-center justify-center gap-1 text-[8px] font-bold tracking-widest text-slate-400 uppercase sm:text-[9px]">
                    <Crosshair className="h-2.5 w-2.5" />
                    <span>ELIM</span>
                  </div>
                  <div className="font-mono text-xs font-black text-rose-400 tabular-nums sm:text-sm">
                    {player ? player.eliminations : 0}
                  </div>
                </div>
              </div>
            )}

            {!isExploration && player && player.alive && hpRatio < 0.2 && !matchResult && (
              <div className="flex items-center gap-1.5 rounded-xl border border-rose-500 bg-rose-950/95 px-3 py-1 text-[10px] font-black tracking-wide text-rose-100 uppercase shadow-lg">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>Peringatan Kritis: Kendaraan Berasap Tebal ({hpPct}% HP)</span>
              </div>
            )}

            {hud.pickupNotification && (
              <div
                key={hud.pickupNotification.id}
                className={`flex max-w-[260px] items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-xl sm:max-w-sm ${
                  hud.pickupNotification.kind === 'special'
                    ? 'border-emerald-400 bg-emerald-950/95 text-emerald-100'
                    : hud.pickupNotification.kind === 'weapon'
                    ? 'border-amber-400 bg-[#0b1120]/95 text-white'
                    : hud.pickupNotification.kind === 'repair'
                    ? 'border-emerald-500/80 bg-[#0b1120]/95 text-emerald-100'
                    : 'border-sky-400/80 bg-[#0b1120]/95 text-sky-100'
                }`}
              >
                {hud.pickupNotification.kind === 'special' ? (
                  <SchoolLogo version={0} className="h-7 w-7 shrink-0" />
                ) : hud.pickupNotification.kind === 'weapon' && hud.pickupNotification.weaponType ? (
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900"
                    style={{
                      color: WEAPON_PICKUP_CATALOG[hud.pickupNotification.weaponType].accentHex,
                    }}
                  >
                    <WeaponHudIcon weapon={hud.pickupNotification.weaponType} className="h-4 w-4" />
                  </div>
                ) : (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-amber-300">
                    <Sparkles className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-black tracking-wide uppercase">
                    {hud.pickupNotification.title}
                  </div>
                  <div className="truncate text-[9px] font-medium text-slate-200">
                    {hud.pickupNotification.subtitle}
                  </div>
                </div>
              </div>
            )}

            {hud.killFeed.length > 0 && (
              <div className="flex flex-col items-center gap-1">
                {hud.killFeed.slice(0, 2).map((kf) => (
                  <div
                    key={kf.id}
                    className={`rounded-md px-2 py-0.5 text-[9px] font-bold sm:text-[10px] ${
                      kf.isHighlight
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-[#0b1120]/90 text-slate-200'
                    }`}
                  >
                    {kf.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top-Right: Action Buttons + Minimap Radar */}
          <div className="flex items-start gap-2">
            <div className="pointer-events-auto flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-1.5">
                {isExploration ? (
                  <>
                    <button
                      type="button"
                      onClick={onExitToGarage}
                      className="flex h-9 items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-[10px] font-black whitespace-nowrap text-slate-950 uppercase shadow-lg hover:bg-amber-400 active:scale-95"
                      title="Kembali ke Garasi"
                    >
                      <Wrench className="h-3.5 w-3.5 shrink-0" />
                      <span>Kembali ke Garasi</span>
                    </button>
                    {onSwitchArena && (
                      <button
                        type="button"
                        onClick={onSwitchArena}
                        className="flex h-9 items-center gap-1 rounded-xl border border-emerald-400/60 bg-[#0b1120]/90 px-2.5 text-[10px] font-black whitespace-nowrap text-emerald-300 uppercase hover:border-emerald-300 active:scale-95"
                        title="Pindah Arena Lain"
                      >
                        <MapIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden sm:inline">Ganti Arena</span>
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onBackToMenu}
                    className="flex h-9 items-center gap-1 rounded-xl border border-slate-700 bg-[#0b1120]/90 px-2.5 text-[10px] font-black text-slate-100 uppercase hover:border-amber-400 active:scale-95"
                    title="Kembali ke Menu"
                  >
                    <Home className="h-3.5 w-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Menu</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-amber-500/50 bg-[#0b1120]/90 px-2.5 text-[10px] font-black whitespace-nowrap text-amber-300 uppercase hover:border-amber-400 active:scale-95"
                  title="Jeda Permainan (PAUSE)"
                >
                  <Pause className="h-3.5 w-3.5 shrink-0" />
                  <span>PAUSE</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-[#0b1120]/90 text-white hover:border-amber-400 active:scale-95"
                  title="Suara"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-emerald-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onToggleTouch}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border bg-[#0b1120]/90 active:scale-95 ${
                    showTouch ? 'border-amber-400 text-amber-400' : 'border-slate-700 text-slate-400'
                  }`}
                  title="Kontrol Sentuh"
                >
                  <Gamepad2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Tactical Circular Mini Map (shows weapons & Paluhombo crates in Exploration Mode) */}
            <div className="flex flex-col items-center gap-1">
              <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-slate-600/90 bg-[#0b1120]/92 shadow-lg sm:h-26 sm:w-26">
                <div className="absolute inset-2 rounded-full border border-slate-700/60" />
                <div className="absolute inset-4 rounded-full border border-slate-800/70" />
                <div className="absolute inset-x-0 top-1/2 h-px bg-slate-800" />
                <div className="absolute inset-y-0 left-1/2 w-px bg-slate-800" />
                <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[7px] font-black text-slate-500">
                  U
                </span>
                {isExploration &&
                  hud.pickupBlips?.map((pk) => {
                    const nx = 50 + (pk.x / arena.radius) * 44;
                    const nz = 50 + (pk.z / arena.radius) * 44;
                    return (
                      <span
                        key={pk.id}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                          pk.kind === 'special'
                            ? 'h-2 w-2 rounded-sm bg-emerald-400 ring-1 ring-emerald-950'
                            : 'h-1.5 w-1.5 rounded-full bg-amber-300/90'
                        }`}
                        style={{ left: `${nx}%`, top: `${nz}%` }}
                      />
                    );
                  })}
                {hud.radarBlips.map((b) => {
                  if (!b.alive) return null;
                  const nx = 50 + (b.x / arena.radius) * 44;
                  const nz = 50 + (b.z / arena.radius) * 44;
                  return (
                    <span
                      key={b.id}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                        b.id === localPlayerId
                          ? 'z-10 h-2.5 w-2.5 bg-amber-400 ring-2 ring-white'
                          : isExploration
                          ? 'h-1.5 w-1.5 bg-sky-400'
                          : 'h-1.5 w-1.5 bg-rose-500'
                      }`}
                      style={{ left: `${nx}%`, top: `${nz}%` }}
                    />
                  );
                })}
              </div>
              {isExploration && (
                <div className="flex items-center gap-2 rounded-md bg-[#0b1120]/85 px-1.5 py-0.5 text-[8px] font-bold text-slate-300">
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-300" />
                    Senjata
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-1.5 w-1.5 rounded-xs bg-emerald-400" />
                    Paluhombo
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Spectating hint if local player is eliminated while match continues */}
        {player && !player.alive && !matchResult && (
          <div className="pointer-events-auto mx-auto mb-4 flex flex-col items-center gap-2 rounded-xl border border-rose-500/40 bg-[#0b1120]/95 px-4 py-2.5 text-center shadow-xl">
            <div className="text-xs font-black text-rose-400 uppercase">
              Kendaraan Anda Hancur (Kalah) — Menyaksikan Sisa Pertandingan ({opponentsAlive} Lawan Tersisa)
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onExitToGarage}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400"
              >
                Keluar ke Garasi
              </button>
              <button
                type="button"
                onClick={onBackToMenu}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:border-amber-400"
              >
                Kembali ke Menu
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pause Modal */}
      {paused && !matchResult && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-amber-500/35 bg-[#0f172a] p-5 shadow-2xl">
            <div className="text-center">
              <h2 className="text-xl font-black tracking-wider text-white uppercase">
                {showSettings
                  ? 'PENGATURAN'
                  : isExploration
                  ? 'EKSPLORASI DIJEDA'
                  : 'PERMAINAN DIJEDA'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">{arena.name}</p>
            </div>

            {showSettings ? (
              <div className="mt-4 space-y-3.5 text-left">
                {/* Audio & Volume */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black tracking-wide text-slate-200 uppercase">
                      Suara &amp; Musik
                    </span>
                    <button
                      type="button"
                      onClick={onToggleMute}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase ${
                        muted
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      {muted ? 'Mati' : 'Aktif'}
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {[
                      { label: '25%', val: 0.25 },
                      { label: '50%', val: 0.5 },
                      { label: '75%', val: 0.75 },
                      { label: '100%', val: 1.0 },
                    ].map((opt) => {
                      const active = !muted && Math.abs(volume - opt.val) < 0.08;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => onChangeVolume?.(opt.val)}
                          className={`rounded-lg py-1.5 text-[10px] font-black uppercase ${
                            active
                              ? 'bg-amber-500 text-slate-950'
                              : 'border border-slate-700 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Steering Sensitivity */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                  <div className="text-[11px] font-black tracking-wide text-slate-200 uppercase">
                    Sensitivitas Kemudi
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {[
                      { label: 'Halus', val: 0.78 },
                      { label: 'Standar', val: 1.0 },
                      { label: 'Lincah', val: 1.22 },
                    ].map((opt) => {
                      const active = Math.abs(steerSensitivity - opt.val) < 0.06;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => onChangeSteerSensitivity?.(opt.val)}
                          className={`rounded-lg py-1.5 text-[10px] font-black uppercase ${
                            active
                              ? 'bg-amber-500 text-slate-950'
                              : 'border border-slate-700 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Camera Angle */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-black tracking-wide text-slate-200 uppercase">
                    <Camera className="h-3.5 w-3.5 text-amber-400" />
                    Sudut Kamera
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-1">
                    {CAMERA_ANGLES.map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onChangeCameraMode?.(cam.id)}
                        className={`rounded-lg py-1.5 text-[9px] font-black uppercase ${
                          activeCameraMode === cam.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'border border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Touch Controls Toggle */}
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                  <span className="flex items-center gap-1.5 text-[11px] font-black tracking-wide text-slate-200 uppercase">
                    <Gamepad2 className="h-3.5 w-3.5 text-amber-400" />
                    Kontrol Sentuh
                  </span>
                  <button
                    type="button"
                    onClick={onToggleTouch}
                    className={`rounded-lg px-3 py-1 text-[10px] font-black uppercase ${
                      showTouch
                        ? 'bg-amber-500 text-slate-950'
                        : 'border border-slate-700 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {showTouch ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/50 bg-slate-800 py-2.5 text-sm font-black text-amber-300 uppercase active:scale-95"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Kembali
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-2 text-center">
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 uppercase active:scale-95"
                >
                  <Play className="h-4 w-4 fill-current" />
                  LANJUTKAN
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/45 bg-sky-500/15 py-2.5 text-sm font-bold text-sky-200 uppercase active:scale-95"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  PENGATURAN
                </button>
                {isExploration && onSwitchArena && (
                  <button
                    type="button"
                    onClick={onSwitchArena}
                    className="w-full rounded-xl border border-emerald-500/50 bg-emerald-500/15 py-2.5 text-sm font-bold text-emerald-300 uppercase active:scale-95"
                  >
                    Pilih / Ganti Arena
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExitToGarage}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-bold text-slate-100 uppercase active:scale-95"
                >
                  <Wrench className="h-4 w-4 text-amber-400" />
                  KEMBALI KE GARASI
                </button>
                <button
                  type="button"
                  onClick={onBackToMenu}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 py-2.5 text-xs font-bold text-slate-400 uppercase hover:text-amber-300 active:scale-95"
                >
                  <Home className="h-4 w-4" />
                  Kembali ke Menu
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Match Victory / Last Car Standing Result Modal */}
      {matchResult && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-3 sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-amber-500/40 bg-[#0f172a] p-4 shadow-2xl sm:p-6">
            <div className="flex flex-col items-center text-center">
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                  isVictory ? 'bg-amber-500/20 text-amber-400' : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                {isVictory ? <Trophy className="h-6 w-6" /> : <Skull className="h-6 w-6" />}
              </div>
              <h2 className="mt-2 text-lg font-black tracking-wider text-white uppercase sm:text-2xl">
                {isVictory ? 'JUARA LAST CAR STANDING!' : 'HASIL AKHIR PERTANDINGAN'}
              </h2>
            </div>

            {/* Winner Spotlight */}
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs sm:grid-cols-5">
              <div>
                <div className="text-[9px] font-bold text-amber-300 uppercase">Pemenang</div>
                <div className="truncate font-black text-white">{matchResult.record.winnerName}</div>
              </div>
              <div>
                <div className="text-[9px] font-bold text-amber-300 uppercase">No. Absen</div>
                <div className="font-mono font-black text-white">
                  {winnerParticipant?.nomorAbsen || matchResult.record.winnerAbsen || '-'}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold text-amber-300 uppercase">Kendaraan</div>
                <div className="truncate font-bold text-slate-100">
                  {VEHICLES[matchResult.record.winnerVehicleId]?.name || matchResult.record.winnerVehicleId}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold text-amber-300 uppercase">Dikalahkan</div>
                <div className="font-mono font-black text-rose-300 tabular-nums">
                  {matchResult.record.winnerEliminations ?? winnerParticipant?.eliminations ?? 0} Kendaraan
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold text-amber-300 uppercase">Durasi Bertahan</div>
                <div className="font-mono font-black text-emerald-300 tabular-nums">
                  {formatDuration(winnerParticipant?.survivedSec ?? matchResult.record.durationSec)}
                </div>
              </div>
            </div>

            {/* Defeated Players & Full Standings */}
            <div className="mt-3">
              <div className="mb-1 text-[10px] font-black tracking-wider text-slate-400 uppercase">
                Daftar Pemain Kalah &amp; Peringkat ({defeatedParticipants.length} Kalah)
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/70">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[10px] text-slate-400 uppercase">
                    <tr>
                      <th className="px-2.5 py-1.5">#</th>
                      <th className="px-2.5 py-1.5">Peserta (Absen)</th>
                      <th className="px-2.5 py-1.5">Kendaraan</th>
                      <th className="px-2.5 py-1.5 text-center">Status</th>
                      <th className="px-2.5 py-1.5 text-right">Elim</th>
                      <th className="px-2.5 py-1.5 text-right">Bertahan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {sortedParticipants.map((p, idx) => (
                      <tr key={`${p.name}_${idx}`} className={p.placement === 1 ? 'bg-amber-500/10' : ''}>
                        <td className="px-2.5 py-1.5 font-mono font-bold text-amber-400 tabular-nums">
                          #{p.placement}
                        </td>
                        <td className="px-2.5 py-1.5 font-bold text-white">
                          {p.name}
                          {p.nomorAbsen ? (
                            <span className="ml-1 text-[10px] text-slate-400">#{p.nomorAbsen}</span>
                          ) : null}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-300">
                          {VEHICLES[p.vehicleId]?.name || p.vehicleId}
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          {p.placement === 1 ? (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-300 uppercase">
                              Juara
                            </span>
                          ) : (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 uppercase">
                              Kalah
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-bold text-rose-400 tabular-nums">
                          {p.eliminations}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-slate-300 tabular-nums">
                          {formatDuration(p.survivedSec)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2.5 text-xs font-black text-slate-950 uppercase sm:text-sm"
              >
                <RotateCcw className="h-4 w-4" />
                {playAgainLabel}
              </button>
              <button
                type="button"
                onClick={onExitToGarage}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-xs font-bold text-white uppercase sm:text-sm"
              >
                Garasi
              </button>
              <button
                type="button"
                onClick={onBackToMenu}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-slate-900 px-3 py-2.5 text-xs font-bold text-amber-300 uppercase sm:text-sm"
              >
                <Home className="h-4 w-4" />
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
