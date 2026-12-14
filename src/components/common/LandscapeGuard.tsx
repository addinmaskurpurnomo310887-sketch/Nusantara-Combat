import React, { useCallback, useEffect, useState } from 'react';
import { RotateCw, Maximize2, Smartphone, Home, AlertTriangle } from 'lucide-react';

interface LandscapeGuardProps {
  showBackToMenu?: boolean;
  onBackToMenu?: () => void;
}

function isTouchCapable(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({
  showBackToMenu = false,
  onBackToMenu,
}) => {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [showFirstPrompt, setShowFirstPrompt] = useState(() => {
    if (typeof window === 'undefined') return false;
    const isTouch = isTouchCapable();
    const small = window.innerWidth < 1100 || window.innerHeight < 760;
    return (isTouch || small) && !document.fullscreenElement;
  });
  const [lockUnsupported, setLockUnsupported] = useState(false);
  const [attemptedLock, setAttemptedLock] = useState(false);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth;
      const mobileViewport = window.innerWidth < 920 || isTouchCapable();
      setIsPortraitMobile(portrait && mobileViewport);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  const requestLandscapeAndFullscreen = useCallback(async () => {
    setAttemptedLock(true);
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen();
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          await docEl.webkitRequestFullscreen();
        }
      }
    } catch {
      // Fullscreen may be blocked in embedded previews; continue to orientation check
    }

    let lockOk = false;
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
        lockOk = true;
      }
    } catch {
      lockOk = false;
    }

    if (!lockOk) {
      setLockUnsupported(true);
    } else {
      setLockUnsupported(false);
    }

    if (window.innerWidth >= window.innerHeight) {
      setShowFirstPrompt(false);
    }
  }, []);

  // Arm first player interaction on touch devices if first prompt was bypassed
  useEffect(() => {
    if (!isTouchCapable()) return;
    const onFirstTouch = () => {
      if (document.fullscreenElement) return;
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        orientation.lock('landscape').catch(() => {
          setLockUnsupported(true);
        });
      }
    };
    window.addEventListener('pointerdown', onFirstTouch, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstTouch);
  }, []);

  // 1. Mandatory Portrait Blocker (when device is vertical on mobile/Android)
  if (isPortraitMobile) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090d16] p-6 text-center">
        <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
          <RotateCw className="h-10 w-10" />
        </div>
        <h2 className="text-xl font-black tracking-wide text-white uppercase">
          Putar HP ke Mode Landscape
        </h2>
        <p className="mt-2 max-w-xs text-sm text-slate-300">
          Nusantara Combat dimainkan dalam posisi horizontal (landscape) agar kontrol joystick kiri dan tombol tempur kanan nyaman dijangkau ibu jari.
        </p>

        {lockUnsupported && (
          <div className="mt-3 flex max-w-xs items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-left text-xs font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Browser ini tidak mendukung penguncian orientasi otomatis. Putar HP Anda secara manual ke posisi mendatar.
            </span>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={() => void requestLandscapeAndFullscreen()}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-black text-slate-950 active:scale-95"
          >
            <Maximize2 className="h-4 w-4" />
            Masuk Layar Penuh &amp; Landscape
          </button>
          {showBackToMenu && onBackToMenu && (
            <button
              type="button"
              onClick={onBackToMenu}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-bold text-slate-200 active:scale-95"
            >
              <Home className="h-4 w-4" />
              Kembali ke Menu
            </button>
          )}
        </div>
      </div>
    );
  }

  // 2. First-Open Fullscreen & Landscape Request (on Android / mobile touch open)
  if (showFirstPrompt) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090d16]/95 p-4 text-center">
        <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-[#0f172a] p-5 shadow-2xl">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-400">
            <Smartphone className="h-7 w-7 rotate-90" />
          </div>
          <h2 className="text-lg font-black tracking-wide text-white uppercase">
            Mode Layar Penuh &amp; Landscape
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Untuk pengalaman tempur terbaik di Android, izinkan tampilan layar penuh dan orientasi landscape sebelum memulai.
          </p>

          {attemptedLock && lockUnsupported && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-left text-[11px] font-semibold text-amber-200">
              <RotateCw className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Penguncian orientasi otomatis tidak didukung browser. Silakan aktifkan rotasi layar dan putar HP ke posisi mendatar.
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={async () => {
                await requestLandscapeAndFullscreen();
                setShowFirstPrompt(false);
              }}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black tracking-wide text-slate-950 uppercase active:scale-95"
            >
              <Maximize2 className="h-4 w-4" />
              Aktifkan Layar Penuh
            </button>
            <button
              type="button"
              onClick={() => setShowFirstPrompt(false)}
              className="min-h-[46px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 uppercase active:scale-95"
            >
              Lanjutkan
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
