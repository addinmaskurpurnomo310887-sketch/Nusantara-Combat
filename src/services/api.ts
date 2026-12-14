import {
  AiDifficulty,
  ArenaId,
  CombatInput,
  CombatantSnapshot,
  MatchRecord,
  RoomMember,
  RoomSummary,
  StudentSession,
  VehicleId,
} from '../types/game';

export interface AuthStatusResponse {
  configuredViaEnv: boolean;
  requiresClaim: boolean;
}

export async function loginStudent(
  namaLengkap: string,
  nomorAbsen: string
): Promise<StudentSession> {
  const res = await fetch('/api/student/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ namaLengkap, nomorAbsen }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal masuk sebagai siswa.');
  return data.student;
}

export async function submitSoloMatch(record: MatchRecord): Promise<void> {
  await fetch('/api/matches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  });
}

export async function fetchRooms(): Promise<RoomSummary[]> {
  const res = await fetch('/api/rooms');
  const data = await res.json();
  return data.rooms || [];
}

export async function getTeacherAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/teacher/status');
  return res.json();
}

export async function claimTeacherPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/teacher/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal mengatur kode akses guru.');
  return data.token;
}

export async function loginTeacher(passcode: string): Promise<string> {
  const res = await fetch('/api/teacher/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Kode akses guru salah.');
  return data.token;
}

export async function exchangeGoogleTeacherToken(idToken: string): Promise<string> {
  const res = await fetch('/api/teacher/google-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Akun Google tidak memiliki akses guru.');
  return data.token;
}

export async function fetchTeacherDashboard(token: string) {
  const res = await fetch('/api/teacher/dashboard', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memuat dashboard guru.');
  return data;
}

export async function uploadSchoolLogo(token: string, dataUrl: string): Promise<void> {
  const res = await fetch('/api/teacher/logo', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal mengunggah logo.');
}

export async function deleteSchoolLogo(token: string): Promise<void> {
  const res = await fetch('/api/teacher/logo', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Gagal menghapus logo.');
}

export async function closeTeacherRoom(token: string, roomId: string): Promise<void> {
  await fetch(`/api/teacher/rooms/${encodeURIComponent(roomId)}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function resetTeacherRecords(token: string): Promise<void> {
  await fetch('/api/teacher/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export type LobbyPayload = {
  roomId: string;
  roomName: string;
  arenaId: ArenaId;
  aiDifficulty?: AiDifficulty;
  hostId: string;
  members: RoomMember[];
};

export type MatchStatePayload = {
  elapsedSec: number;
  combatants: CombatantSnapshot[];
  projectiles: Array<{
    id: string;
    ownerId: string;
    kind: string;
    x: number;
    y: number;
    z: number;
    rotY: number;
  }>;
  mines?: Array<{
    id: string;
    ownerId: string;
    x: number;
    y: number;
    z: number;
    armTimer: number;
  }>;
  barrels: Array<{ id: string; intact: boolean }>;
  destructibles?: Array<{ id: string; intact: boolean }>;
  pickups: Array<{ id: string; active: boolean }>;
  events: Array<Record<string, unknown>>;
};
