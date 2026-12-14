import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AiDifficulty,
  ArenaId,
  CombatantSnapshot,
  ExplorationAiOption,
  GameMode,
  StudentSession,
  VehicleId,
} from './types/game';
import { auth } from './firebase';
import { FirebaseErrorBoundary } from './components/common/FirebaseErrorBoundary';
import { LandscapeGuard } from './components/common/LandscapeGuard';
import { TitleScreen } from './components/title/TitleScreen';
import { StudentLoginModal } from './components/auth/StudentLoginModal';
import { TeacherLoginModal } from './components/auth/TeacherLoginModal';
import { GarageScreen } from './components/garage/GarageScreen';
import { CombatArenaView } from './components/arena/CombatArenaView';
import { TeacherDashboard } from './components/teacher/TeacherDashboard';
import { multiplayerClient } from './services/multiplayerClient';
import { audioEngine } from './audio/AudioEngine';

type AppScreen = 'title' | 'garage' | 'combat' | 'teacher';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('title');
  const [showStudentLogin, setShowStudentLogin] = useState(false);
  const [showTeacherLogin, setShowTeacherLogin] = useState(false);

  const [student, setStudent] = useState<StudentSession | null>(null);
  const [playerId] = useState(() => `p_${Math.random().toString(36).slice(2, 10)}`);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  const [selectedVehicle, setSelectedVehicle] = useState<VehicleId>('kijang_tempur');
  const [selectedArena, setSelectedArena] = useState<ArenaId>('kampung_nusantara');
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('easy');
  const [explorationAi, setExplorationAi] = useState<ExplorationAiOption>('none');
  const [combatMode, setCombatMode] = useState<GameMode>('solo_ai');
  const [garageTab, setGarageTab] = useState<'vehicle' | 'arena' | 'lobby'>('vehicle');
  const [garageModeChoice, setGarageModeChoice] = useState<'battle' | 'exploration'>('battle');
  const [mpInitialCombatants, setMpInitialCombatants] = useState<CombatantSnapshot[] | undefined>(undefined);
  const [matchKey, setMatchKey] = useState(1);
  const [logoVersion, setLogoVersion] = useState(1);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return unsub;
  }, []);

  // Listen for WebSocket match start when inside Garage Lobby
  useEffect(() => {
    if (screen !== 'garage') return;
    multiplayerClient.setHandlers({
      onMatchStart: (data) => {
        setSelectedArena(data.arenaId);
        setMpInitialCombatants(data.combatants);
        setCombatMode('multiplayer_ffa');
        setMatchKey((k) => k + 1);
        setScreen('combat');
      },
    });
  }, [screen]);

  const handleStudentLoginSuccess = (s: StudentSession) => {
    setStudent(s);
    setShowStudentLogin(false);
    setScreen('garage');
  };

  const handleTeacherAuthSuccess = (token: string) => {
    setTeacherToken(token);
    setShowTeacherLogin(false);
    setScreen('teacher');
  };

  const handleLaunchSolo = useCallback(() => {
    setCombatMode('solo_ai');
    setGarageModeChoice('battle');
    setMpInitialCombatants(undefined);
    setMatchKey((k) => k + 1);
    setScreen('combat');
  }, []);

  const handleLaunchExploration = useCallback(() => {
    setCombatMode('exploration');
    setGarageModeChoice('exploration');
    setMpInitialCombatants(undefined);
    setMatchKey((k) => k + 1);
    setScreen('combat');
  }, []);

  const handleReplaySolo = useCallback(() => {
    setMatchKey((k) => k + 1);
  }, []);

  const handleExitToGarage = useCallback(() => {
    setGarageTab('vehicle');
    setScreen('garage');
  }, []);

  const handleOpenArenaMenu = useCallback(() => {
    setGarageTab('arena');
    setScreen('garage');
  }, []);

  const handleBackToMenu = useCallback(() => {
    multiplayerClient.leaveRoom();
    audioEngine.startMusic(false);
    setScreen('title');
  }, []);

  return (
    <FirebaseErrorBoundary>
      <div className="h-dvh w-screen overflow-hidden bg-[#0b0f17] text-slate-100">
        <LandscapeGuard showBackToMenu={screen !== 'title'} onBackToMenu={handleBackToMenu} />

        {screen === 'title' && (
          <TitleScreen
            logoVersion={logoVersion}
            onStartClick={() => {
              if (student) {
                setScreen('garage');
              } else {
                setShowStudentLogin(true);
              }
            }}
            onTeacherClick={() => {
              if (teacherToken) {
                setScreen('teacher');
              } else {
                setShowTeacherLogin(true);
              }
            }}
          />
        )}

        {screen === 'garage' && student && (
          <GarageScreen
            student={student}
            playerId={playerId}
            selectedVehicle={selectedVehicle}
            selectedArena={selectedArena}
            aiDifficulty={aiDifficulty}
            explorationAi={explorationAi}
            initialTab={garageTab}
            initialModeChoice={garageModeChoice}
            onSelectVehicle={setSelectedVehicle}
            onSelectArena={setSelectedArena}
            onSelectDifficulty={setAiDifficulty}
            onSelectExplorationAi={setExplorationAi}
            onBackToTitle={() => setScreen('title')}
            onLaunchSolo={handleLaunchSolo}
            onLaunchExploration={handleLaunchExploration}
          />
        )}

        {screen === 'combat' && student && (
          <CombatArenaView
            arenaId={selectedArena}
            vehicleId={selectedVehicle}
            mode={combatMode}
            aiDifficulty={aiDifficulty}
            explorationAi={explorationAi}
            student={student}
            localPlayerId={playerId}
            initialCombatants={mpInitialCombatants}
            matchKey={matchKey}
            onExitToGarage={handleExitToGarage}
            onOpenArenaMenu={handleOpenArenaMenu}
            onBackToMenu={handleBackToMenu}
            onReplaySolo={handleReplaySolo}
          />
        )}

        {screen === 'teacher' && teacherToken && (
          <TeacherDashboard
            token={teacherToken}
            firebaseUser={firebaseUser}
            logoVersion={logoVersion}
            onLogoUpdated={() => setLogoVersion((v) => v + 1)}
            onLogout={() => {
              setTeacherToken(null);
              void signOut(auth);
              setScreen('title');
            }}
          />
        )}

        {showStudentLogin && (
          <StudentLoginModal
            onClose={() => setShowStudentLogin(false)}
            onSuccess={handleStudentLoginSuccess}
          />
        )}

        {showTeacherLogin && (
          <TeacherLoginModal
            onClose={() => setShowTeacherLogin(false)}
            onAuthenticated={handleTeacherAuthSuccess}
          />
        )}
      </div>
    </FirebaseErrorBoundary>
  );
}
