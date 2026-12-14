import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  ArrowLeft,
  Swords,
  Users,
  MapPin,
  Shield,
  Zap,
  Gauge,
  RefreshCw,
  Check,
  CheckCircle2,
  Eye,
  ChevronDown,
  ChevronUp,
  RotateCw,
  Sparkles,
  Compass,
} from 'lucide-react';
import {
  AiDifficulty,
  ArenaId,
  ExplorationAiOption,
  RoomMember,
  RoomSummary,
  StudentSession,
  VehicleId,
} from '../../types/game';
import { VEHICLE_LIST, VEHICLES } from '../../data/vehicles';
import { ARENA_LIST, ARENAS } from '../../data/arenas';
import {
  afterDraw,
  applyStudioEnvironment,
  createContactShadowTexture,
  createGroundTexture,
  createOptimizedRenderer,
  detectSoftwareGl,
} from '../../game/three/materials';
import { buildVehicleModel } from '../../game/three/vehicles/VehicleMeshBuilder';
import { fetchRooms } from '../../services/api';
import { multiplayerClient } from '../../services/multiplayerClient';
import { audioEngine } from '../../audio/AudioEngine';

interface GarageScreenProps {
  student: StudentSession;
  playerId: string;
  selectedVehicle: VehicleId;
  selectedArena: ArenaId;
  aiDifficulty: AiDifficulty;
  explorationAi: ExplorationAiOption;
  initialTab?: 'vehicle' | 'arena' | 'lobby';
  initialModeChoice?: 'battle' | 'exploration';
  onSelectVehicle: (v: VehicleId) => void;
  onSelectArena: (a: ArenaId) => void;
  onSelectDifficulty: (d: AiDifficulty) => void;
  onSelectExplorationAi: (opt: ExplorationAiOption) => void;
  onBackToTitle: () => void;
  onLaunchSolo: () => void;
  onLaunchExploration: () => void;
}

const AI_DIFFICULTY_OPTIONS: Array<{
  id: AiDifficulty;
  label: string;
  hint: string;
  activeClass: string;
}> = [
  {
    id: 'easy',
    label: 'EASY',
    hint: 'Pasif & santai · cocok untuk eksplorasi',
    activeClass: 'bg-emerald-500 text-slate-950',
  },
  {
    id: 'normal',
    label: 'NORMAL',
    hint: 'Mulai agresif & mencari senjata',
    activeClass: 'bg-amber-500 text-slate-950',
  },
  {
    id: 'hard',
    label: 'HARD',
    hint: 'Agresif, cerdas menghindar & aktif',
    activeClass: 'bg-rose-500 text-white',
  },
];

type CameraPreset = 'hero' | 'front' | 'side' | 'rear' | 'top';

const CAMERA_PRESETS: Record<CameraPreset, { label: string; pos: [number, number, number] }> = {
  hero: { label: 'Sudut 3/4', pos: [5.4, 2.7, 6.2] },
  front: { label: 'Depan', pos: [0.1, 2.1, 7.6] },
  side: { label: 'Samping', pos: [7.6, 2.1, 0.1] },
  rear: { label: 'Belakang', pos: [-1.4, 2.5, -7.2] },
  top: { label: 'Atas', pos: [0.2, 7.4, 3.2] },
};

export const GarageScreen: React.FC<GarageScreenProps> = ({
  student,
  playerId,
  selectedVehicle,
  selectedArena,
  aiDifficulty,
  explorationAi,
  initialTab = 'vehicle',
  initialModeChoice = 'battle',
  onSelectVehicle,
  onSelectArena,
  onSelectDifficulty,
  onSelectExplorationAi,
  onBackToTitle,
  onLaunchSolo,
  onLaunchExploration,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const vehicleGroupRef = useRef<THREE.Group | null>(null);
  const contactShadowRef = useRef<THREE.Texture | null>(null);

  const cameraPresetTargetRef = useRef<THREE.Vector3 | null>(null);
  const autoRotateRef = useRef<boolean>(true);

  const existingLobby = multiplayerClient.getCurrentLobby();
  const [tab, setTab] = useState<'vehicle' | 'arena' | 'lobby'>(
    existingLobby ? 'lobby' : initialTab
  );
  const [gameModeChoice, setGameModeChoice] = useState<'battle' | 'exploration'>(
    existingLobby ? 'battle' : initialModeChoice
  );
  const [previewVehicle, setPreviewVehicle] = useState<VehicleId>(selectedVehicle);
  const [confirmedVehicle, setConfirmedVehicle] = useState<boolean>(false);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('hero');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [joinedRoomId, setJoinedRoomId] = useState<string | null>(existingLobby?.roomId ?? null);
  const [roomName, setRoomName] = useState(existingLobby?.roomName ?? '');
  const [lobbyMembers, setLobbyMembers] = useState<RoomMember[]>(existingLobby?.members ?? []);
  const [hostId, setHostId] = useState<string>(existingLobby?.hostId ?? '');
  const [lobbyError, setLobbyError] = useState('');
  const [connecting, setConnecting] = useState(false);

  const previewSpec = VEHICLES[previewVehicle] || VEHICLES.kijang_tempur;
  const selectedSpec = VEHICLES[selectedVehicle] || VEHICLES.kijang_tempur;
  const currentArena = ARENAS[selectedArena];

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    if (!joinedRoomId) {
      setTab(initialTab);
    }
  }, [initialTab, joinedRoomId]);

  useEffect(() => {
    if (!joinedRoomId) {
      setGameModeChoice(initialModeChoice);
    }
  }, [initialModeChoice, joinedRoomId]);

  // Mount isolated 3D Showroom Garage
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createOptimizedRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090e1a);
    scene.fog = new THREE.FogExp2(0x090e1a, 0.024);

    const envTex = applyStudioEnvironment(renderer, scene);
    const contactTex = createContactShadowTexture();
    contactShadowRef.current = contactTex;

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.3,
      140
    );
    camera.position.set(5.4, 2.7, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 11.5;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.target.set(0, 1.15, 0);

    const onControlStart = () => {
      cameraPresetTargetRef.current = null;
      setActivePreset(null);
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Showroom Lighting + Softbox Panels
    const key = new THREE.DirectionalLight(0xfff1d6, 1.9);
    key.position.set(9, 14, 9);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    scene.add(key);

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.78);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0xf59e0b, 1.15);
    rim.position.set(-9, 6, -9);
    scene.add(rim);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xe0f2fe, 2.6, 8, 4);
      softbox.position.set(0, 6.8, 0);
      softbox.lookAt(0, 0, 0);
      scene.add(softbox);
    }

    // Polished Showroom Floor
    const floorTex = createGroundTexture(
      '#182234',
      '#0b1120',
      '#f59e0b',
      renderer.capabilities.getMaxAnisotropy(),
      10
    );
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(34, 48),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.38 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Illuminated Showroom Turntable Plinth
    const plinthBase = new THREE.Mesh(
      new THREE.CylinderGeometry(3.85, 4.15, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.8 })
    );
    plinthBase.position.y = 0.07;
    plinthBase.receiveShadow = true;
    scene.add(plinthBase);

    const plinthDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(3.55, 3.65, 0.1, 48),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.85 })
    );
    plinthDeck.position.y = 0.18;
    plinthDeck.receiveShadow = true;
    scene.add(plinthDeck);

    const haloRing = new THREE.Mesh(
      new THREE.RingGeometry(3.66, 3.82, 64),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
    );
    haloRing.rotation.x = -Math.PI / 2;
    haloRing.position.y = 0.15;
    scene.add(haloRing);

    // Showroom Architectural Columns, Light Truss & Overhead LED Strips
    const colMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.72 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.8 });

    const bayRadius = 14.5;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const cx = Math.cos(ang) * bayRadius;
      const cz = Math.sin(ang) * bayRadius;

      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 9.2, 0.95), colMat);
      col.position.set(cx, 4.6, cz);
      col.rotation.y = -ang;
      scene.add(col);

      const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 7.6, 0.14), ledMat);
      accentStrip.position.set(Math.cos(ang) * (bayRadius - 0.5), 4.4, Math.sin(ang) * (bayRadius - 0.5));
      scene.add(accentStrip);
    }

    const overheadRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.18, 12, 48),
      gantryMat
    );
    overheadRing.rotation.x = Math.PI / 2;
    overheadRing.position.y = 7.2;
    scene.add(overheadRing);

    const overheadLedRing = new THREE.Mesh(
      new THREE.RingGeometry(6.3, 6.55, 48),
      ledMat
    );
    overheadLedRing.rotation.x = Math.PI / 2;
    overheadLedRing.position.y = 7.05;
    scene.add(overheadLedRing);

    // Turntable Vehicle Holder
    const holder = new THREE.Group();
    holder.position.y = 0.23;
    scene.add(holder);
    vehicleGroupRef.current = holder;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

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

      if (autoRotateRef.current) {
        holder.rotation.y += dt * 0.38;
      }

      const presetTarget = cameraPresetTargetRef.current;
      if (presetTarget) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, presetTarget.x, 6.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, presetTarget.y, 6.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, presetTarget.z, 6.5, dt);
        if (camera.position.distanceTo(presetTarget) < 0.04) {
          cameraPresetTargetRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      floorTex.dispose();
      envTex.dispose();
      contactTex.dispose();
      scene.clear();
      renderer.dispose();
    };
  }, []);

  // Swap 3D vehicle preview in showroom whenever previewVehicle changes
  useEffect(() => {
    const holder = vehicleGroupRef.current;
    if (!holder) return;
    holder.clear();
    const rig = buildVehicleModel(previewVehicle, contactShadowRef.current || undefined);
    rig.setEquippedWeapon(null); // Showroom always shows unarmed combat chassis
    holder.add(rig.root);
  }, [previewVehicle]);

  // Keep preview synced if selectedVehicle changes externally
  useEffect(() => {
    setPreviewVehicle(selectedVehicle);
  }, [selectedVehicle]);

  // Sync multiplayer lobby state
  useEffect(() => {
    multiplayerClient.setHandlers({
      onLobby: (lobby) => {
        setJoinedRoomId(lobby.roomId);
        setRoomName(lobby.roomName);
        setHostId(lobby.hostId);
        setLobbyMembers(lobby.members);
        onSelectArena(lobby.arenaId);
        if (lobby.aiDifficulty) {
          onSelectDifficulty(lobby.aiDifficulty);
        }
        setLobbyError('');
      },
      onError: (msg) => setLobbyError(msg),
      onRoomClosed: (reason) => {
        setJoinedRoomId(null);
        setLobbyMembers([]);
        setLobbyError(reason);
      },
    });
    void refreshRooms();
  }, [onSelectArena, onSelectDifficulty]);

  const refreshRooms = async () => {
    try {
      const list = await fetchRooms();
      setRooms(list);
    } catch {
      // ignore
    }
  };

  const handleCameraPreset = (preset: CameraPreset) => {
    audioEngine.playUiClick();
    const [x, y, z] = CAMERA_PRESETS[preset].pos;
    cameraPresetTargetRef.current = new THREE.Vector3(x, y, z);
    setActivePreset(preset);
  };

  const handleJoinRoom = async (roomId: string, customName?: string) => {
    setConnecting(true);
    setLobbyError('');
    try {
      audioEngine.playUiClick();
      await multiplayerClient.connect();
      multiplayerClient.joinRoom({
        roomId,
        roomName: customName,
        playerId,
        namaLengkap: student.namaLengkap,
        nomorAbsen: student.nomorAbsen,
        vehicleId: selectedVehicle,
        arenaId: selectedArena,
        aiDifficulty,
      });
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Gagal terhubung ke ruang.');
    } finally {
      setConnecting(false);
    }
  };

  const handleLeaveRoom = () => {
    audioEngine.playUiClick();
    multiplayerClient.leaveRoom();
    setJoinedRoomId(null);
    setLobbyMembers([]);
    void refreshRooms();
  };

  const handlePreviewVehicle = (v: VehicleId) => {
    audioEngine.playUiClick();
    setPreviewVehicle(v);
    setConfirmedVehicle(false);
  };

  const handleChooseVehicle = () => {
    audioEngine.playPickup();
    onSelectVehicle(previewVehicle);
    setConfirmedVehicle(true);
    if (joinedRoomId) {
      multiplayerClient.updateSetup(previewVehicle, selectedArena, aiDifficulty);
    }
  };

  const handleConfirmVehicle = () => {
    audioEngine.playUiClick();
    onSelectVehicle(previewVehicle);
    setConfirmedVehicle(true);
    if (joinedRoomId) {
      multiplayerClient.updateSetup(previewVehicle, selectedArena, aiDifficulty);
    }
    setTab(joinedRoomId ? 'lobby' : 'arena');
  };

  const handleArenaPick = (a: ArenaId) => {
    audioEngine.playUiClick();
    onSelectArena(a);
    if (joinedRoomId && hostId === playerId) {
      multiplayerClient.updateSetup(selectedVehicle, a, aiDifficulty);
    }
  };

  const handleDifficultyPick = (d: AiDifficulty) => {
    audioEngine.playUiClick();
    onSelectDifficulty(d);
    if (joinedRoomId && hostId === playerId) {
      multiplayerClient.updateSetup(selectedVehicle, selectedArena, d);
    }
  };

  const isPreviewSelected = previewVehicle === selectedVehicle;

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#090e1a]">
      {/* Isolated 3D Showroom Garage */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Top Showroom Header Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (joinedRoomId) multiplayerClient.leaveRoom();
              onBackToTitle();
            }}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0f172a]/90 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400/60 active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Menu</span>
          </button>

          <div className="rounded-xl border border-slate-700/80 bg-[#0f172a]/90 px-3 py-1.5">
            <div className="text-[9px] font-bold tracking-wider text-amber-400 uppercase">
              SHOWROOM GARASI 3D · {student.namaLengkap} (#{student.nomorAbsen})
            </div>
            <div className="flex items-center gap-2 text-xs font-black text-white">
              <span>Preview: {previewSpec.name}</span>
              <span className="text-slate-500">·</span>
              <span className="text-emerald-300">Dipilih: {selectedSpec.name}</span>
            </div>
          </div>
        </div>

        {/* Showroom Camera Angle Presets */}
        <div className="pointer-events-auto hidden items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0f172a]/90 p-1 md:flex">
          {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handleCameraPreset(p)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                activePreset === p
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {CAMERA_PRESETS[p].label}
            </button>
          ))}
          <div className="mx-1 h-4 w-px bg-slate-700" />
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClick();
              setAutoRotate((r) => !r);
            }}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
              autoRotate ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            <RotateCw className="h-3 w-3" />
            <span>Putar</span>
          </button>
        </div>
      </div>

      {/* Bottom Consolidated Showroom Dock (Collapsible so center 3D showroom can be viewed full-screen) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-10 flex flex-col items-center px-2 sm:bottom-3">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-t-xl border border-b-0 border-slate-700/90 bg-[#0f172a]/95 px-3.5 py-1 text-[10px] font-black tracking-wider text-amber-300 uppercase hover:text-amber-200"
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{dockCollapsed ? 'Tampilkan Panel Garasi' : 'Sembunyikan Panel'}</span>
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto max-h-[62dvh] w-[96vw] max-w-6xl overflow-y-auto rounded-2xl border border-slate-700/90 bg-[#0f172a]/95 p-2.5 shadow-2xl sm:max-h-none sm:p-3.5">
            {/* Dock Navigation Tabs + Launch Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab('vehicle')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-black tracking-wide whitespace-nowrap uppercase transition ${
                    tab === 'vehicle'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  1. Garasi Kendaraan
                </button>
                <button
                  type="button"
                  onClick={() => setTab('arena')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-black tracking-wide whitespace-nowrap uppercase transition ${
                    tab === 'arena'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  2. Pilih Arena
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGameModeChoice('battle');
                    setTab('lobby');
                    void refreshRooms();
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black tracking-wide whitespace-nowrap uppercase transition ${
                    tab === 'lobby'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>3. Ruang Pertandingan</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Primary Game Mode Switch: 1. BATTLE MODE vs 2. EXPLORATION MODE */}
                {!joinedRoomId && (
                  <div className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/95 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        setGameModeChoice('battle');
                      }}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-black whitespace-nowrap uppercase transition ${
                        gameModeChoice === 'battle'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Swords className="h-3 w-3 shrink-0" />
                      <span>Battle Mode</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        setGameModeChoice('exploration');
                        if (tab === 'lobby') setTab('arena');
                      }}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-black whitespace-nowrap uppercase transition ${
                        gameModeChoice === 'exploration'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Compass className="h-3 w-3 shrink-0" />
                      <span>Exploration Mode</span>
                    </button>
                  </div>
                )}

                {gameModeChoice === 'exploration' && !joinedRoomId ? (
                  <>
                    <div className="flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-slate-900/90 p-1">
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          onSelectExplorationAi('none');
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[10px] font-black whitespace-nowrap uppercase transition ${
                          explorationAi === 'none'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Tanpa AI
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          onSelectExplorationAi('passive_ai');
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[10px] font-black whitespace-nowrap uppercase transition ${
                          explorationAi === 'passive_ai'
                            ? 'bg-sky-400 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Dengan AI Pasif
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        audioEngine.startMusic(true);
                        onLaunchExploration();
                      }}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-black tracking-wider whitespace-nowrap text-slate-950 uppercase shadow-lg active:scale-95"
                    >
                      <Compass className="h-4 w-4 shrink-0" />
                      <span>Mulai Eksplorasi</span>
                    </button>
                  </>
                ) : (
                  <>
                    {(!joinedRoomId || (hostId === playerId && lobbyMembers.length <= 1)) && (
                      <div
                        className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/90 p-1"
                        title={AI_DIFFICULTY_OPTIONS.find((o) => o.id === aiDifficulty)?.hint}
                      >
                        <span className="px-1.5 text-[10px] font-black text-slate-400 uppercase">AI</span>
                        {AI_DIFFICULTY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleDifficultyPick(opt.id)}
                            title={opt.hint}
                            className={`rounded-lg px-2 py-1 text-[10px] font-black whitespace-nowrap uppercase transition ${
                              aiDifficulty === opt.id
                                ? opt.activeClass
                                : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {joinedRoomId ? (
                      hostId === playerId ? (
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.playUiClick();
                            multiplayerClient.startRoom();
                          }}
                          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-black tracking-wider whitespace-nowrap text-slate-950 uppercase shadow-lg active:scale-95"
                        >
                          <Swords className="h-4 w-4" />
                          <span>
                            Mulai ({lobbyMembers.length === 1 ? '1 Pemain + AI' : `${lobbyMembers.length} Pemain FFA`})
                          </span>
                        </button>
                      ) : (
                        <span className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300">
                          Menunggu Host Memulai...
                        </span>
                      )
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={connecting}
                          onClick={() => {
                            setTab('lobby');
                            void handleJoinRoom('ruang-paluhombo-1');
                          }}
                          className="flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-black tracking-wider whitespace-nowrap text-emerald-300 uppercase hover:bg-emerald-500/25 active:scale-95"
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span>{connecting ? 'Menghubungkan...' : 'Masuk Lobby'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.playUiClick();
                            audioEngine.startMusic(true);
                            onLaunchSolo();
                          }}
                          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-black tracking-wider whitespace-nowrap text-slate-950 uppercase shadow-lg active:scale-95"
                        >
                          <Swords className="h-4 w-4" />
                          <span>Main Solo vs AI ({aiDifficulty.toUpperCase()})</span>
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Tab 1: 6 Vehicles Showroom + PILIH KENDARAAN + KONFIRMASI */}
            {tab === 'vehicle' && (
              <div className="mt-2.5 grid grid-cols-1 gap-3 lg:grid-cols-12">
                {/* 6 Vehicle Roster Cards */}
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:col-span-7">
                  {VEHICLE_LIST.map((v) => {
                    const isPreview = v.id === previewVehicle;
                    const isChosen = v.id === selectedVehicle;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handlePreviewVehicle(v.id)}
                        className={`flex flex-col justify-between rounded-xl border p-2 text-left transition ${
                          isPreview
                            ? 'border-amber-400 bg-amber-500/15'
                            : isChosen
                            ? 'border-emerald-500/70 bg-emerald-500/10'
                            : 'border-slate-700 bg-slate-900/80 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-3 w-3 shrink-0 rounded-sm border border-white/25"
                              style={{ backgroundColor: v.primaryColor }}
                            />
                            <span className="text-[9px] font-bold text-slate-400">{v.originTag}</span>
                          </div>
                          {isChosen && (
                            <span className="text-[9px] font-black text-emerald-400 uppercase">
                              Dipilih
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate text-xs font-black text-white">{v.name}</div>
                        <div className="truncate text-[10px] font-semibold text-amber-300">
                          {v.special.name}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected/Previewed Vehicle Stats + PILIH KENDARAAN & KONFIRMASI */}
                <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/75 p-2.5 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-black text-white">{previewSpec.name}</div>
                        <div className="text-[10px] text-slate-400">{previewSpec.nickname}</div>
                      </div>
                      <div className="text-right">
                        <div className="flex items-center justify-end gap-1 text-[10px] font-bold text-amber-300">
                          <Sparkles className="h-3 w-3" />
                          <span>{previewSpec.special.name}</span>
                        </div>
                        <div className="text-[9px] text-slate-400">Tanpa senjata awal</div>
                      </div>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                      <StatRow
                        icon={<Gauge className="h-3 w-3 text-sky-400" />}
                        label="Kecepatan"
                        value={previewSpec.stats.speed}
                      />
                      <StatRow
                        icon={<Shield className="h-3 w-3 text-emerald-400" />}
                        label="Ketahanan"
                        value={previewSpec.stats.durability}
                      />
                      <StatRow
                        icon={<Zap className="h-3 w-3 text-amber-400" />}
                        label="Akselerasi"
                        value={previewSpec.stats.acceleration}
                      />
                      <StatRow
                        icon={<Eye className="h-3 w-3 text-rose-400" />}
                        label="Kelincahan"
                        value={previewSpec.stats.agility}
                      />
                    </div>
                  </div>

                  {/* Required PILIH KENDARAAN and KONFIRMASI buttons */}
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleChooseVehicle}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black uppercase transition active:scale-95 ${
                        isPreviewSelected
                          ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{isPreviewSelected ? 'TERPILIH' : 'PILIH KENDARAAN'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmVehicle}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 uppercase hover:bg-amber-400 active:scale-95"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{confirmedVehicle ? 'KONFIRMASI ✓' : 'KONFIRMASI'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Arena Selection with Live 3D Vehicle Preview Indicator */}
            {tab === 'arena' && (
              <div className="mt-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-[11px]">
                  <span className="font-bold text-slate-300">
                    Preview 3D Siap Tanding: <strong className="text-amber-300">{selectedSpec.name}</strong> · Spesial: <strong className="text-emerald-300">{selectedSpec.special.name}</strong>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Geser area 3D di atas untuk melihat kendaraan dari berbagai sudut
                  </span>
                </div>
                <div className="grid max-h-[34vh] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 lg:grid-cols-3">
                  {ARENA_LIST.map((a) => {
                    const active = a.id === selectedArena;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => handleArenaPick(a.id)}
                        className={`flex flex-col justify-between rounded-xl border p-2 text-left transition ${
                          active
                            ? 'border-emerald-400 bg-emerald-500/15'
                            : 'border-slate-700 bg-slate-900/80 hover:border-slate-500'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[9px] font-bold tracking-wider text-emerald-400 uppercase">
                              {a.regionLabel}
                            </span>
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          </div>
                          <div className="mt-0.5 truncate text-xs font-black text-white sm:text-[13px]">{a.name}</div>
                          <p className="mt-1 line-clamp-2 text-[10px] text-slate-300">{a.description}</p>
                        </div>
                        <div className="mt-1.5 text-[9px] font-bold text-slate-400">
                          Objek: {a.obstacles.length} · BBM: {a.barrels.length}
                          {a.id === 'kota_metropolitan'
                            ? ` · Jalan Layang`
                            : a.id === 'pegunungan_lawu'
                            ? ` · Gunung & Jembatan`
                            : a.id === 'pelabuhan_nusantara'
                            ? ` · Dermaga & Peti Kemas`
                            : a.id === 'pantura_racing_war'
                            ? ` · Jalur Pantura & Rel KA`
                            : a.bridges?.length
                            ? ` · Jembatan: ${a.bridges.length}`
                            : ` · Tanjakan: ${a.ramps.length}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tab 3: Room Lobby */}
            {tab === 'lobby' && (
              <div className="mt-2.5 space-y-2">
                {lobbyError && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
                    {lobbyError}
                  </div>
                )}

                {!joinedRoomId ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-300 uppercase">
                          Daftar Ruang Pertandingan ({selectedSpec.name})
                        </span>
                        <button
                          type="button"
                          onClick={() => void refreshRooms()}
                          className="flex items-center gap-1 text-[11px] font-bold text-amber-400 hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" /> Segarkan
                        </button>
                      </div>
                      <div className="max-h-24 space-y-1.5 overflow-y-auto pr-1">
                        {rooms.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900 px-3 py-2"
                          >
                            <div>
                              <div className="text-xs font-bold text-white">{r.name}</div>
                              <div className="text-[10px] text-slate-400">
                                {ARENAS[r.arenaId]?.name} · {r.playerCount}/{r.maxPlayers} Pemain
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={connecting || r.status === 'playing'}
                              onClick={() => void handleJoinRoom(r.id)}
                              className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-black text-slate-950 disabled:opacity-50"
                            >
                              {r.status === 'playing' ? 'Berlangsung' : 'Gabung'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                      <div>
                        <div className="text-xs font-bold text-white uppercase">
                          Buat Ruang Baru (Last Car Standing)
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Kendaraan terkonfirmasi: <strong className="text-amber-300">{selectedSpec.name}</strong> di <strong className="text-emerald-300">{currentArena.name}</strong>.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={connecting}
                        onClick={() =>
                          void handleJoinRoom(
                            `room-${Date.now().toString(36)}`,
                            `Arena ${student.namaLengkap}`
                          )
                        }
                        className="mt-2 w-full rounded-lg bg-sky-500 px-4 py-2 text-xs font-black text-slate-950 uppercase hover:bg-sky-400"
                      >
                        {connecting ? 'Menghubungkan...' : 'Buat & Masuk Ruang Baru'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-500/30 bg-slate-900/80 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-emerald-400 uppercase">
                          {roomName} ({lobbyMembers.length} Pemain Bergabung)
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {lobbyMembers.length === 1
                            ? 'Mode Otomatis: 1 Pemain vs 4 AI Nusantara (jika dimulai sekarang)'
                            : 'Mode Pertandingan: Free-For-All Semua Pemain Saling Lawan (Last Car Standing)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLeaveRoom}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-bold text-rose-300"
                      >
                        Keluar Ruang
                      </button>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-2">
                      {lobbyMembers.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-white"
                        >
                          <span className="font-bold">{m.namaLengkap}</span>{' '}
                          <span className="text-slate-400">#{m.nomorAbsen}</span>{' '}
                          <span className="text-amber-300">({VEHICLES[m.vehicleId]?.name || m.vehicleId})</span>
                          {m.isHost && (
                            <span className="ml-1.5 rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                              HOST
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const StatRow: React.FC<{ icon: React.ReactNode; label: string; value: number }> = ({
  icon,
  label,
  value,
}) => (
  <div>
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-1 text-slate-300">
        {icon}
        {label}
      </span>
      <span className="font-mono font-bold text-white tabular-nums">{value}</span>
    </div>
    <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
      <div
        className="h-full rounded-full bg-amber-400"
        style={{ width: `${Math.min(100, value)}%` }}
      />
    </div>
  </div>
);
