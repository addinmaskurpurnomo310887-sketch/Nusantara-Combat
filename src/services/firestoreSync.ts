import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ArenaId, MatchRecord, StudentRecord, VehicleId } from '../types/game';

const BOOTSTRAPPED_TEACHER_EMAIL = 'addinpurnomo18@guru.sd.belajar.id';

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean.length > 0 ? clean : `id_${Date.now()}`;
}

export async function verifyTeacherAdminAccess(user: User): Promise<boolean> {
  if (!user.emailVerified) return false;
  if (user.email === BOOTSTRAPPED_TEACHER_EMAIL) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncTeacherDashboardWithFirestore(
  user: User,
  serverStudents: StudentRecord[],
  serverMatches: MatchRecord[]
): Promise<{ students: StudentRecord[]; matches: MatchRecord[] }> {
  const uid = user.uid;

  // 1. Ensure school setting doc exists
  const settingPath = 'settings/school';
  try {
    const settingRef = doc(db, 'settings', 'school');
    const settingSnap = await getDoc(settingRef);
    const payload = {
      schoolName: 'SDN Paluhombo 02',
      editionLabel: 'NUSANTARA COMBAT',
      updatedBy: uid.slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    if (!settingSnap.exists()) {
      await setDoc(settingRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingPath);
  }

  // 2. Read existing Firestore students
  const studentsMap = new Map<string, StudentRecord>();
  try {
    const q = query(collection(db, 'students'), orderBy('wins', 'desc'), limit(100));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      studentsMap.set(d.id, {
        id: d.id,
        namaLengkap: String(data.namaLengkap || ''),
        nomorAbsen: String(data.nomorAbsen || ''),
        matchesPlayed: Number(data.matchesPlayed) || 0,
        wins: Number(data.wins) || 0,
        eliminations: Number(data.eliminations) || 0,
        lastVehicleId: data.lastVehicleId as VehicleId | undefined,
        lastArenaId: data.lastArenaId as ArenaId | undefined,
        lastSeenAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'students');
  }

  // 3. Upsert server students with higher/newer stats into Firestore
  for (const s of serverStudents) {
    const sid = sanitizeId(s.id);
    const existing = studentsMap.get(sid);
    if (!existing) {
      const ref = doc(db, 'students', sid);
      const newDoc: Record<string, unknown> = {
        studentId: sid,
        namaLengkap: s.namaLengkap.trim().slice(0, 80) || 'Siswa',
        nomorAbsen: s.nomorAbsen.trim().slice(0, 20) || '0',
        matchesPlayed: Math.max(0, Math.round(s.matchesPlayed)),
        wins: Math.max(0, Math.round(s.wins)),
        eliminations: Math.max(0, Math.round(s.eliminations)),
        ownerUid: uid.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (s.lastVehicleId) newDoc.lastVehicleId = s.lastVehicleId.slice(0, 40);
      if (s.lastArenaId) newDoc.lastArenaId = s.lastArenaId.slice(0, 40);
      try {
        await setDoc(ref, newDoc);
        studentsMap.set(sid, { ...s, id: sid });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `students/${sid}`);
      }
    } else if (
      s.matchesPlayed > existing.matchesPlayed ||
      s.wins > existing.wins ||
      s.eliminations > existing.eliminations
    ) {
      const ref = doc(db, 'students', sid);
      const updatePayload: Record<string, unknown> = {
        namaLengkap: s.namaLengkap.trim().slice(0, 80) || existing.namaLengkap,
        matchesPlayed: Math.max(existing.matchesPlayed, Math.round(s.matchesPlayed)),
        wins: Math.max(existing.wins, Math.round(s.wins)),
        eliminations: Math.max(existing.eliminations, Math.round(s.eliminations)),
        updatedAt: serverTimestamp(),
      };
      if (s.lastVehicleId) updatePayload.lastVehicleId = s.lastVehicleId.slice(0, 40);
      if (s.lastArenaId) updatePayload.lastArenaId = s.lastArenaId.slice(0, 40);
      try {
        await updateDoc(ref, updatePayload);
        studentsMap.set(sid, {
          ...existing,
          matchesPlayed: Number(updatePayload.matchesPlayed),
          wins: Number(updatePayload.wins),
          eliminations: Number(updatePayload.eliminations),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `students/${sid}`);
      }
    }
  }

  // 4. Read existing Firestore matches
  const matchesMap = new Map<string, MatchRecord>();
  try {
    const q = query(collection(db, 'matches'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      const createdTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      matchesMap.set(d.id, {
        id: d.id,
        timestamp: createdTs,
        arenaId: (data.arenaId || 'kampung_nusantara') as ArenaId,
        mode: data.mode === 'multiplayer_ffa' ? 'multiplayer_ffa' : 'solo_ai',
        winnerName: String(data.winnerName || ''),
        winnerVehicleId: (data.winnerVehicleId || 'kijang_tempur') as VehicleId,
        playerCount: Number(data.playerCount) || 1,
        aiCount: Number(data.aiCount) || 0,
        durationSec: Number(data.durationSec) || 0,
        participants: [],
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matches');
  }

  // 5. Persist any new server matches to Firestore
  for (const m of serverMatches) {
    const mid = sanitizeId(m.id);
    if (!matchesMap.has(mid)) {
      const ref = doc(db, 'matches', mid);
      try {
        await setDoc(ref, {
          matchId: mid,
          arenaId: m.arenaId.slice(0, 40),
          mode: m.mode === 'multiplayer_ffa' ? 'multiplayer_ffa' : 'solo_ai',
          winnerName: m.winnerName.slice(0, 80) || 'Seri',
          winnerVehicleId: m.winnerVehicleId.slice(0, 40),
          playerCount: Math.max(0, Math.round(m.playerCount)),
          aiCount: Math.max(0, Math.round(m.aiCount)),
          durationSec: Math.max(0, Math.round(m.durationSec)),
          ownerUid: uid.slice(0, 128),
          createdAt: serverTimestamp(),
        });
        matchesMap.set(mid, { ...m, id: mid });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `matches/${mid}`);
      }
    }
  }

  const mergedStudents = Array.from(studentsMap.values()).sort(
    (a, b) => b.wins - a.wins || b.eliminations - a.eliminations
  );
  const mergedMatches = Array.from(matchesMap.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return { students: mergedStudents, matches: mergedMatches };
}

export async function clearFirestoreTeacherRecords(): Promise<void> {
  try {
    const sSnap = await getDocs(query(collection(db, 'students'), limit(100)));
    for (const d of sSnap.docs) {
      await deleteDoc(doc(db, 'students', d.id));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'students');
  }

  try {
    const mSnap = await getDocs(query(collection(db, 'matches'), limit(100)));
    for (const d of mSnap.docs) {
      await deleteDoc(doc(db, 'matches', d.id));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'matches');
  }
}
