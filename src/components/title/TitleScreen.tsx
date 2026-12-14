import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Volume2, VolumeX, Play, ShieldCheck } from 'lucide-react';
import {
  afterDraw,
  applyStudioEnvironment,
  createContactShadowTexture,
  createGroundTexture,
  createOptimizedRenderer,
  detectSoftwareGl,
} from '../../game/three/materials';
import { buildVehicleModel } from '../../game/three/vehicles/VehicleMeshBuilder';
import { SchoolLogo } from '../common/SchoolLogo';
import { audioEngine } from '../../audio/AudioEngine';

interface TitleScreenProps {
  logoVersion: number;
  onStartClick: () => void;
  onTeacherClick: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  logoVersion,
  onStartClick,
  onTeacherClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [muted, setMuted] = useState(audioEngine.isMuted());

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createOptimizedRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1120);
    scene.fog = new THREE.FogExp2(0x0b1120, 0.022);

    const envTex = applyStudioEnvironment(renderer, scene);
    const contactShadowTex = createContactShadowTexture();

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.5,
      180
    );

    // 3-point warm/cool studio lighting
    const key = new THREE.DirectionalLight(0xffedd5, 2.1);
    key.position.set(14, 22, 16);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    scene.add(key);

    const hemi = new THREE.HemisphereLight(0x60a5fa, 0x1e293b, 0.75);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0xf97316, 1.35);
    rim.position.set(-16, 10, -14);
    scene.add(rim);

    // Combat tarmac platform
    const groundTex = createGroundTexture(
      '#1e293b',
      '#0f172a',
      '#f59e0b',
      renderer.capabilities.getMaxAnisotropy(),
      14
    );
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(58, 48),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.85, metalness: 0.15 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(9.2, 9.6, 48),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = 0.03;
    scene.add(stageRing);

    // Hero combat vehicles staged on the Nusantara diorama
    const showcaseGroup = new THREE.Group();
    const heroRig = buildVehicleModel('kijang_tempur', contactShadowTex);
    heroRig.root.position.set(3.2, 0, 0.5);
    heroRig.root.rotation.y = -0.45;
    showcaseGroup.add(heroRig.root);

    const angkotRig = buildVehicleModel('angkot_thunder', contactShadowTex);
    angkotRig.root.position.set(-1.2, 0, 4.6);
    angkotRig.root.rotation.y = 0.35;
    showcaseGroup.add(angkotRig.root);

    const pikapRig = buildVehicleModel('pikap_garuda', contactShadowTex);
    pikapRig.root.position.set(7.4, 0, -4.4);
    pikapRig.root.rotation.y = -0.95;
    showcaseGroup.add(pikapRig.root);

    const trukRig = buildVehicleModel('truk_badai', contactShadowTex);
    trukRig.root.position.set(-3.6, 0, -5.6);
    trukRig.root.rotation.y = 0.72;
    showcaseGroup.add(trukRig.root);

    const sedanRig = buildVehicleModel('sedan_pantura', contactShadowTex);
    sedanRig.root.position.set(8.2, 0, 3.8);
    sedanRig.root.rotation.y = -1.2;
    showcaseGroup.add(sedanRig.root);

    const jeepRig = buildVehicleModel('jeep_rimba', contactShadowTex);
    jeepRig.root.position.set(-6.4, 0, 0.2);
    jeepRig.root.rotation.y = 1.05;
    showcaseGroup.add(jeepRig.root);

    scene.add(showcaseGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    const camTarget = new THREE.Vector3(2.2, 1.4, -0.5);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      // Cinematic sweeping camera orbit
      const orbitAngle = Math.sin(t * 0.22) * 0.65 + 0.55;
      const radius = 15.5 + Math.sin(t * 0.35) * 1.4;
      const targetX = Math.sin(orbitAngle) * radius + 2.0;
      const targetZ = Math.cos(orbitAngle) * radius;
      const targetY = 4.6 + Math.sin(t * 0.4) * 0.9;

      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 3.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 3.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 3.2, dt);
      camera.lookAt(camTarget);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    camera.position.set(11, 5.5, 13);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      groundTex.dispose();
      envTex.dispose();
      contactShadowTex.dispose();
      scene.clear();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        audioEngine.unlock();
        audioEngine.startMusic(false);
        audioEngine.playUiClick();
        onStartClick();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStartClick]);

  const handleStart = () => {
    audioEngine.unlock();
    audioEngine.startMusic(false);
    audioEngine.playUiClick();
    onStartClick();
  };

  const handleTeacher = () => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    onTeacherClick();
  };

  const handleToggleMusic = () => {
    audioEngine.unlock();
    const nextMuted = audioEngine.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) {
      audioEngine.startMusic(false);
    }
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0b1120]">
      {/* Isolated 3D WebGL Backdrop */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Left-to-right gradient scrim for clear negative space & crisp title readability */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(95deg, rgba(8,12,22,0.92) 0%, rgba(8,12,22,0.76) 38%, rgba(8,12,22,0.18) 72%, rgba(8,12,22,0.4) 100%)',
        }}
      />

      {/* Foreground Game Shell */}
      <div className="relative z-10 flex h-full w-full flex-col justify-between px-5 py-4 sm:px-8 sm:py-6">
        {/* Top Bar: School Emblem + Audio Toggle */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-[#0f172a]/90 px-3.5 py-2 shadow-xl">
            <SchoolLogo version={logoVersion} className="h-14 w-14 rounded-lg sm:h-16 sm:w-16" />
            <div>
              <div className="text-[10px] font-bold tracking-[0.2em] text-amber-400 uppercase">
                EDISI RESMI SEKOLAH
              </div>
              <div className="text-sm font-black tracking-wide text-white sm:text-base">
                SDN PALUHOMBO 02
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleMusic}
            className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0f172a]/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/60 hover:text-white active:scale-95"
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
            <span>{muted ? 'Musik Mati' : 'Musik Aktif'}</span>
          </button>
        </div>

        {/* Main Hero Lockup & Action Buttons */}
        <div className="my-auto max-w-xl">
          <div className="inline-block border-l-4 border-amber-400 pl-3">
            <span className="text-[11px] font-extrabold tracking-[0.26em] text-amber-400 uppercase sm:text-xs">
              3D VEHICLE COMBAT ARENA
            </span>
          </div>

          {/* Bespoke SVG + Typographic Title Lockup */}
          <div className="mt-2">
            <svg viewBox="0 0 540 122" className="w-full max-w-[460px] drop-shadow-[0_6px_18px_rgba(0,0,0,0.7)]" aria-label="Nusantara Combat">
              <defs>
                <linearGradient id="ncGold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
                <linearGradient id="ncSteel" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="100%" stopColor="#94a3b8" />
                </linearGradient>
              </defs>
              <text
                x="2"
                y="54"
                fill="url(#ncSteel)"
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="900"
                fontSize="54"
                letterSpacing="3"
              >
                NUSANTARA
              </text>
              <text
                x="2"
                y="108"
                fill="url(#ncGold)"
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="900"
                fontSize="58"
                letterSpacing="5"
              >
                COMBAT
              </text>
              <rect x="330" y="70" width="185" height="6" rx="2" fill="#dc2626" />
              <rect x="330" y="82" width="140" height="4" rx="2" fill="#f8fafc" />
            </svg>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xs font-black tracking-[0.25em] text-rose-400 uppercase sm:text-sm">
              LAST CAR STANDING
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-xs font-semibold text-slate-300 sm:text-sm">
              SDN PALUHOMBO 02 EDITION
            </span>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleStart}
              className="flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-7 py-3.5 text-base font-black tracking-wider text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-95 sm:px-9 sm:text-lg"
            >
              <Play className="h-5 w-5 fill-slate-950" />
              MULAI
            </button>

            <button
              type="button"
              onClick={handleTeacher}
              className="flex items-center gap-2 rounded-xl border border-slate-600 bg-[#0f172a]/90 px-5 py-3.5 text-sm font-bold tracking-wide text-slate-100 transition hover:border-amber-400/60 hover:bg-slate-800 active:scale-95 sm:text-base"
            >
              <ShieldCheck className="h-5 w-5 text-amber-400" />
              AKSES GURU
            </button>
          </div>

          <p className="mt-4 text-[11px] font-medium tracking-wide text-slate-400 sm:text-xs">
            WASD / Joystick Setir · Spasi / Tembak · E / Shift Senjata Khusus · F Nitro · Esc Jeda
          </p>
        </div>

        {/* Bottom Credits */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-800/80 pt-3">
          <div>
            <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              Dikembangkan oleh:
            </div>
            <div className="text-xs font-extrabold text-amber-300 sm:text-sm">
              Addin Maskur Purnomo, S.Pd
            </div>
          </div>
          <div className="text-right text-[11px] font-semibold text-slate-400">
            Mode Layar Sentuh Android &amp; Desktop · Free-For-All Arena
          </div>
        </div>
      </div>
    </div>
  );
};
