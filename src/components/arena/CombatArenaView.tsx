import React, { useEffect, useRef, useState } from 'react';
import {
  AiDifficulty,
  ArenaId,
  CameraAngleMode,
  CombatInput,
  CombatantSnapshot,
  ExplorationAiOption,
  GameMode,
  MatchRecord,
  StudentSession,
  VehicleId,
} from '../../types/game';
import { CombatEngine, HudStateSnapshot } from '../../game/combat/CombatEngine';
import { multiplayerClient } from '../../services/multiplayerClient';
import { submitSoloMatch } from '../../services/api';
import { audioEngine } from '../../audio/AudioEngine';
import { CombatHUD } from '../hud/CombatHUD';
import { TouchControls } from '../hud/TouchControls';

interface CombatArenaViewProps {
  arenaId: ArenaId;
  vehicleId: VehicleId;
  mode: GameMode;
  aiDifficulty: AiDifficulty;
  explorationAi?: ExplorationAiOption;
  student: StudentSession;
  localPlayerId: string;
  initialCombatants?: CombatantSnapshot[];
  matchKey: number;
  onExitToGarage: () => void;
  onOpenArenaMenu: () => void;
  onBackToMenu: () => void;
  onReplaySolo: () => void;
}

export const CombatArenaView: React.FC<CombatArenaViewProps> = ({
  arenaId,
  vehicleId,
  mode,
  aiDifficulty,
  explorationAi = 'none',
  student,
  localPlayerId,
  initialCombatants,
  matchKey,
  onExitToGarage,
  onOpenArenaMenu,
  onBackToMenu,
  onReplaySolo,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CombatEngine | null>(null);

  const [hud, setHud] = useState<HudStateSnapshot>({
    player: null,
    aliveCount: 0,
    totalCount: 0,
    elapsedSec: 0,
    radarBlips: [],
    killFeed: [],
    scoreboard: [],
    pickupNotification: null,
  });
  const [paused, setPaused] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraAngleMode>('chase');
  const [muted, setMuted] = useState(audioEngine.isMuted());
  const [volume, setVolume] = useState(() => audioEngine.getMasterVolume());
  const [steerSensitivity, setSteerSensitivity] = useState(1.0);
  const [showTouch, setShowTouch] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024 : true
  );
  const [matchResult, setMatchResult] = useState<{
    record: MatchRecord;
    combatants: CombatantSnapshot[];
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setMatchResult(null);
    setPaused(false);
    setCameraMode('chase');
    audioEngine.startMusic(true);

    const engine = new CombatEngine({
      container,
      arenaId,
      mode,
      aiDifficulty,
      explorationAi,
      cameraMode: 'chase',
      localPlayerId,
      student,
      vehicleId,
      initialCombatants,
      onHudUpdate: setHud,
      onCameraModeChange: setCameraMode,
      onMatchFinish: (record, combatants) => {
        if (mode === 'exploration') return;
        setMatchResult({ record, combatants });
        if (mode === 'solo_ai') {
          void submitSoloMatch(record).catch(() => {});
        }
      },
      onSendMultiplayerInput: (inp) => {
        multiplayerClient.sendInput(inp);
      },
    });
    engine.setSteerSensitivity(steerSensitivity);
    engineRef.current = engine;

    if (mode === 'multiplayer_ffa') {
      multiplayerClient.setHandlers({
        onMatchState: (state) => {
          engine.applyServerState(state);
        },
        onMatchFinish: ({ record, combatants }) => {
          audioEngine.playVictory();
          setMatchResult({ record, combatants });
        },
        onRoomClosed: () => {
          onExitToGarage();
        },
      });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPaused((prev) => {
          const next = !prev;
          engine.setPaused(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
  }, [arenaId, vehicleId, mode, aiDifficulty, explorationAi, localPlayerId, student, initialCombatants, matchKey, onExitToGarage]);

  const handleTouchInput = (partial: Partial<CombatInput>) => {
    engineRef.current?.setTouchInput(partial);
  };

  const handleTogglePause = () => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  };

  const handleToggleMute = () => {
    const next = audioEngine.toggleMute();
    setMuted(next);
  };

  const handleChangeVolume = (nextVol: number) => {
    audioEngine.setMasterVolume(nextVol);
    setVolume(audioEngine.getMasterVolume());
    setMuted(audioEngine.isMuted());
  };

  const handleChangeSteerSensitivity = (nextSens: number) => {
    setSteerSensitivity(nextSens);
    engineRef.current?.setSteerSensitivity(nextSens);
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0b0f17]">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      <CombatHUD
        arenaId={arenaId}
        vehicleId={vehicleId}
        mode={mode}
        explorationAi={explorationAi}
        cameraMode={cameraMode}
        hud={hud}
        muted={muted}
        volume={volume}
        steerSensitivity={steerSensitivity}
        showTouch={showTouch}
        paused={paused}
        matchResult={matchResult}
        localPlayerId={localPlayerId}
        onChangeCameraMode={(nextCam) => {
          setCameraMode(nextCam);
          engineRef.current?.setCameraMode(nextCam);
        }}
        onChangeVolume={handleChangeVolume}
        onChangeSteerSensitivity={handleChangeSteerSensitivity}
        onSwitchArena={() => {
          if (mode === 'multiplayer_ffa') {
            multiplayerClient.leaveRoom();
          }
          audioEngine.startMusic(false);
          onOpenArenaMenu();
        }}
        onToggleMute={handleToggleMute}
        onToggleTouch={() => setShowTouch((s) => !s)}
        onTogglePause={handleTogglePause}
        onExitToGarage={() => {
          if (mode === 'multiplayer_ffa') {
            multiplayerClient.leaveRoom();
          }
          audioEngine.startMusic(false);
          onExitToGarage();
        }}
        onBackToMenu={() => {
          if (mode === 'multiplayer_ffa') {
            multiplayerClient.leaveRoom();
          }
          audioEngine.startMusic(false);
          onBackToMenu();
        }}
        onPlayAgain={() => {
          if (mode === 'solo_ai') {
            onReplaySolo();
          } else {
            audioEngine.startMusic(false);
            onExitToGarage();
          }
        }}
        playAgainLabel={mode === 'solo_ai' ? 'Main Kembali' : 'Main Kembali (Lobby)'}
      />

      {showTouch && !paused && !matchResult && (
        <TouchControls
          primaryWeapon={
            hud.player?.equippedWeapon && hud.player.weaponAmmo > 0
              ? hud.player.equippedWeapon
              : null
          }
          primaryAmmo={hud.player?.weaponAmmo ?? 0}
          primaryCooldown={hud.player?.fireCooldown ?? 0}
          primaryMaxCooldown={hud.player?.fireMaxCooldown ?? 0.5}
          missileWeapon={
            hud.player?.missileWeapon && (hud.player.missileAmmo ?? 0) > 0
              ? hud.player.missileWeapon
              : null
          }
          missileAmmo={hud.player?.missileAmmo ?? 0}
          missileCooldown={hud.player?.missileCooldown ?? 0}
          missileMaxCooldown={hud.player?.missileMaxCooldown ?? 1.2}
          specialReady={(hud.player?.specialCharges ?? 0) > 0 && (hud.player?.specialCooldown ?? 0) <= 0.05}
          specialCharges={hud.player?.specialCharges ?? 0}
          specialCooldown={hud.player?.specialCooldown ?? 0}
          specialMaxCooldown={hud.player?.specialMaxCooldown ?? 10}
          nitroPct={hud.player?.nitro ?? 100}
          explorationMode={mode === 'exploration'}
          onInputChange={handleTouchInput}
        />
      )}
    </div>
  );
};
