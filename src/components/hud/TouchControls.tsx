import React, { useRef, useState } from 'react';
import {
  Crosshair,
  Flame,
  Sparkles,
  Rocket,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { CombatInput, WeaponType } from '../../types/game';
import { WeaponHudIcon } from './CombatHUD';

interface TouchControlsProps {
  primaryWeapon: WeaponType | null;
  primaryAmmo: number;
  primaryCooldown: number;
  primaryMaxCooldown: number;
  missileWeapon: 'missile' | 'rocket_launcher' | null;
  missileAmmo: number;
  missileCooldown: number;
  missileMaxCooldown: number;
  specialReady: boolean;
  specialCharges: number;
  specialCooldown: number;
  specialMaxCooldown: number;
  nitroPct: number;
  explorationMode?: boolean;
  onInputChange: (partial: Partial<CombatInput>) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  primaryWeapon,
  primaryAmmo,
  primaryCooldown,
  primaryMaxCooldown,
  missileWeapon,
  missileAmmo,
  missileCooldown,
  missileMaxCooldown,
  specialReady,
  specialCharges,
  specialCooldown,
  specialMaxCooldown,
  nitroPct,
  explorationMode = false,
  onInputChange,
}) => {
  const stickZoneRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const gasPressedRef = useRef(false);
  const brakePressedRef = useRef(false);
  const stickThrottleRef = useRef(0);

  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [gasActive, setGasActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const [fireActive, setFireActive] = useState(false);
  const [missileActive, setMissileActive] = useState(false);
  const [specialActive, setSpecialActive] = useState(false);
  const [nitroActive, setNitroActive] = useState(false);

  const maxRadius = 46;

  const computeEffectiveThrottle = () => {
    if (gasPressedRef.current && !brakePressedRef.current) return 1;
    if (brakePressedRef.current && !gasPressedRef.current) return -1;
    return stickThrottleRef.current;
  };

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickZoneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });

    const normX = dx / maxRadius;
    const normY = dy / maxRadius;
    const steer = Math.abs(normX) < 0.12 ? 0 : -normX;
    // Left stick focuses on steering; vertical tilt gently assists if pedals aren't pressed
    stickThrottleRef.current = Math.abs(normY) < 0.35 ? 0 : -normY;
    onInputChange({ steer, throttle: computeEffectiveThrottle() });
  };

  const resetStick = () => {
    stickPointerId.current = null;
    stickThrottleRef.current = 0;
    setKnobOffset({ x: 0, y: 0 });
    onInputChange({ steer: 0, throttle: computeEffectiveThrottle() });
  };

  const handleGas = (down: boolean) => {
    gasPressedRef.current = down;
    setGasActive(down);
    onInputChange({ throttle: computeEffectiveThrottle() });
  };

  const handleBrake = (down: boolean) => {
    brakePressedRef.current = down;
    setBrakeActive(down);
    onInputChange({ throttle: computeEffectiveThrottle() });
  };

  const primaryCdPct = primaryWeapon
    ? primaryCooldown <= 0.03
      ? 100
      : Math.max(6, Math.round(((Math.max(0.1, primaryMaxCooldown) - primaryCooldown) / Math.max(0.1, primaryMaxCooldown)) * 100))
    : 0;
  const missileCdPct = missileWeapon
    ? missileCooldown <= 0.03
      ? 100
      : Math.max(6, Math.round(((Math.max(0.1, missileMaxCooldown) - missileCooldown) / Math.max(0.1, missileMaxCooldown)) * 100))
    : 0;
  const specialCdPct =
    specialCharges > 0
      ? specialReady
        ? 100
        : Math.max(6, Math.round(((Math.max(1, specialMaxCooldown) - specialCooldown) / Math.max(1, specialMaxCooldown)) * 100))
      : 0;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 pb-3 sm:px-6 sm:pb-5">
      {/* LEFT THUMB ZONE: Virtual Steering Joystick */}
      <div className="pointer-events-auto flex flex-col items-center gap-1">
        <div
          ref={stickZoneRef}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            stickPointerId.current = e.pointerId;
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current === e.pointerId) {
              updateStick(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current === e.pointerId) {
              resetStick();
            }
          }}
          onPointerCancel={resetStick}
          className="relative flex h-32 w-32 touch-none items-center justify-center rounded-full border-2 border-slate-300/35 bg-[#0b1120]/70 shadow-2xl select-none sm:h-36 sm:w-36"
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-slate-500/45" />
          <ChevronLeft className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-amber-300/80" />
          <ChevronRight className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-amber-300/80" />
          <div
            className="pointer-events-none flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-300 bg-amber-500/90 shadow-lg"
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          >
            <div className="h-4 w-4 rounded-full bg-slate-950/60" />
          </div>
        </div>
        <span className="rounded bg-[#0b1120]/80 px-2 py-0.5 text-[9px] font-black tracking-wider text-slate-300 uppercase">
          Kemudi
        </span>
      </div>

      {/* RIGHT THUMB ZONE: Ergonomic Driving (+ Weapon Cluster in Battle Mode) */}
      <div className="pointer-events-auto flex flex-col items-end gap-2 select-none">
        {/* Top Row: Nitro Boost (+ Spesial, Rudal, Tembak in Battle Mode only) */}
        <div className="flex items-end gap-2 sm:gap-2.5">
          {/* Compact Nitro Boost */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setNitroActive(true);
              onInputChange({ nitro: true });
            }}
            onPointerUp={() => {
              setNitroActive(false);
              onInputChange({ nitro: false });
            }}
            onPointerCancel={() => {
              setNitroActive(false);
              onInputChange({ nitro: false });
            }}
            className={`relative flex touch-none flex-col items-center justify-center overflow-hidden rounded-2xl border-2 text-white shadow-lg transition-transform ${
              explorationMode ? 'h-13 w-20 sm:h-14 sm:w-24' : 'h-12 w-12'
            } ${
              nitroActive
                ? 'scale-95 border-sky-200 bg-sky-500'
                : 'border-sky-400/75 bg-sky-700/85'
            }`}
          >
            <Flame className="h-4 w-4" />
            <span className="text-[8px] font-black uppercase">NITRO</span>
            <div
              className="absolute inset-x-0 bottom-0 h-1 bg-sky-200/90"
              style={{ width: `${Math.max(0, Math.min(100, nitroPct))}%` }}
            />
          </button>

          {!explorationMode && (
            <>
              {/* Tombol Senjata Spesial */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setSpecialActive(true);
              onInputChange({ fireSpecial: true });
            }}
            onPointerUp={() => {
              setSpecialActive(false);
              onInputChange({ fireSpecial: false });
            }}
            onPointerCancel={() => {
              setSpecialActive(false);
              onInputChange({ fireSpecial: false });
            }}
            className={`relative flex h-14 w-14 touch-none flex-col items-center justify-center overflow-hidden rounded-2xl border-2 shadow-lg transition-transform sm:h-16 sm:w-16 ${
              specialActive ? 'scale-95' : ''
            } ${
              specialReady
                ? 'border-emerald-200 bg-amber-400 text-slate-950'
                : specialCharges > 0
                ? 'border-amber-400/70 bg-amber-950/90 text-amber-200'
                : 'border-slate-600/80 bg-[#0b1120]/85 text-slate-400'
            }`}
          >
            <Sparkles className="h-5 w-5" />
            <span className="mt-0.5 text-[8px] font-black uppercase tabular-nums">
              {specialReady
                ? `SPESIAL x${specialCharges}`
                : specialCooldown > 0.1
                ? `${specialCooldown.toFixed(1)}D`
                : 'SPESIAL'}
            </span>
            <div
              className={`absolute inset-x-0 bottom-0 h-1 ${
                specialReady ? 'bg-emerald-700' : 'bg-amber-400'
              }`}
              style={{ width: `${specialCdPct}%` }}
            />
          </button>

          {/* Tombol Rudal */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setMissileActive(true);
              onInputChange({ fireMissile: true });
            }}
            onPointerUp={() => {
              setMissileActive(false);
              onInputChange({ fireMissile: false });
            }}
            onPointerCancel={() => {
              setMissileActive(false);
              onInputChange({ fireMissile: false });
            }}
            className={`relative flex h-14 w-14 touch-none flex-col items-center justify-center overflow-hidden rounded-2xl border-2 shadow-lg transition-transform sm:h-16 sm:w-16 ${
              missileActive ? 'scale-95' : ''
            } ${
              missileWeapon && missileAmmo > 0
                ? 'border-orange-300 bg-orange-600/90 text-white'
                : 'border-slate-600/80 bg-[#0b1120]/85 text-slate-400'
            }`}
          >
            {missileWeapon ? (
              <WeaponHudIcon weapon={missileWeapon} className="h-5 w-5" />
            ) : (
              <Rocket className="h-5 w-5" />
            )}
            <span className="mt-0.5 text-[8px] font-black uppercase tabular-nums">
              {missileWeapon && missileAmmo > 0
                ? missileCooldown > 0.08
                  ? `${missileCooldown.toFixed(1)}D`
                  : `RUDAL ${missileAmmo}`
                : 'RUDAL'}
            </span>
            <div
              className="absolute inset-x-0 bottom-0 h-1 bg-amber-200"
              style={{ width: `${missileCdPct}%` }}
            />
          </button>

          {/* Tombol Tembak Utama */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setFireActive(true);
              onInputChange({ firePrimary: true });
            }}
            onPointerUp={() => {
              setFireActive(false);
              onInputChange({ firePrimary: false });
            }}
            onPointerCancel={() => {
              setFireActive(false);
              onInputChange({ firePrimary: false });
            }}
            className={`relative flex h-16 w-16 touch-none flex-col items-center justify-center overflow-hidden rounded-full border-2 shadow-xl transition-transform sm:h-20 sm:w-20 ${
              fireActive ? 'scale-95' : ''
            } ${
              primaryWeapon && primaryAmmo > 0
                ? 'border-rose-200 bg-rose-600/95 text-white'
                : missileWeapon && missileAmmo > 0
                ? 'border-rose-300/75 bg-rose-700/80 text-white'
                : 'border-slate-600/85 bg-[#0b1120]/85 text-slate-300'
            }`}
          >
            {primaryWeapon ? (
              <WeaponHudIcon weapon={primaryWeapon} className="h-6 w-6 sm:h-7 sm:w-7" />
            ) : (
              <Crosshair className="h-6 w-6 sm:h-7 sm:w-7" />
            )}
            <span className="mt-0.5 text-[9px] font-black uppercase tabular-nums">
              {primaryWeapon && primaryAmmo > 0 ? `TEMBAK ${primaryAmmo}` : 'TEMBAK'}
            </span>
            <div
              className="absolute inset-x-2 bottom-1 h-1 rounded-full bg-white/80"
              style={{ width: `${primaryCdPct}%` }}
            />
          </button>
            </>
          )}
        </div>

        {/* Bottom Driving Pedals: Tombol Rem & Tombol Gas */}
        <div className="flex items-end gap-2 sm:gap-2.5">
          {/* Tombol Rem / Mundur */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              handleBrake(true);
            }}
            onPointerUp={() => handleBrake(false)}
            onPointerCancel={() => handleBrake(false)}
            className={`flex h-13 w-20 touch-none flex-col items-center justify-center rounded-2xl border-2 font-black text-white shadow-lg transition-transform sm:h-14 sm:w-22 ${
              brakeActive
                ? 'scale-95 border-amber-200 bg-amber-600'
                : 'border-amber-500/75 bg-slate-900/90 text-amber-300'
            }`}
          >
            <ChevronDown className="h-5 w-5" />
            <span className="text-[10px] tracking-wider uppercase">REM</span>
          </button>

          {/* Tombol Gas */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              handleGas(true);
            }}
            onPointerUp={() => handleGas(false)}
            onPointerCancel={() => handleGas(false)}
            className={`flex h-14 w-28 touch-none flex-col items-center justify-center rounded-2xl border-2 font-black text-white shadow-xl transition-transform sm:h-16 sm:w-32 ${
              gasActive
                ? 'scale-95 border-emerald-200 bg-emerald-500 text-slate-950'
                : 'border-emerald-400/90 bg-emerald-600/90 text-white'
            }`}
          >
            <ChevronUp className="h-5 w-5" />
            <span className="text-[11px] tracking-wider uppercase">GAS</span>
          </button>
        </div>
      </div>
    </div>
  );
};
