import fs from 'fs';
import path from 'path';
import { MatchRecord, StudentRecord, VehicleId, ArenaId } from '../src/types/game';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

export interface PersistedStore {
  teacherPasswordHash: string | null;
  schoolLogoFilename: string | null;
  schoolLogoMime: string | null;
  students: StudentRecord[];
  matches: MatchRecord[];
}

const DEFAULT_STORE: PersistedStore = {
  teacherPasswordHash: null,
  schoolLogoFilename: null,
  schoolLogoMime: null,
  students: [],
  matches: [],
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): PersistedStore {
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) {
    fs.writeFileSync(STORE_FILE, JSON.stringify(DEFAULT_STORE, null, 2), 'utf-8');
    return { ...DEFAULT_STORE, students: [], matches: [] };
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    return {
      teacherPasswordHash: parsed.teacherPasswordHash ?? null,
      schoolLogoFilename: parsed.schoolLogoFilename ?? null,
      schoolLogoMime: parsed.schoolLogoMime ?? null,
      students: Array.isArray(parsed.students) ? parsed.students : [],
      matches: Array.isArray(parsed.matches) ? parsed.matches : [],
    };
  } catch {
    return { ...DEFAULT_STORE, students: [], matches: [] };
  }
}

export function saveStore(store: PersistedStore): void {
  ensureDataDir();
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

export function upsertStudentLogin(namaLengkap: string, nomorAbsen: string): StudentRecord {
  const store = loadStore();
  const cleanName = namaLengkap.trim().slice(0, 80);
  const cleanAbsen = nomorAbsen.trim().slice(0, 20);
  const id = `${cleanAbsen.toLowerCase()}__${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const now = new Date().toISOString();

  let existing = store.students.find(
    (s) => s.nomorAbsen.toLowerCase() === cleanAbsen.toLowerCase() && s.namaLengkap.toLowerCase() === cleanName.toLowerCase()
  );

  if (!existing) {
    existing = {
      id,
      namaLengkap: cleanName,
      nomorAbsen: cleanAbsen,
      matchesPlayed: 0,
      wins: 0,
      eliminations: 0,
      lastSeenAt: now,
    };
    store.students.push(existing);
  } else {
    existing.namaLengkap = cleanName;
    existing.lastSeenAt = now;
  }

  saveStore(store);
  return existing;
}

export function recordMatchResult(match: MatchRecord): void {
  const store = loadStore();
  store.matches.unshift(match);
  if (store.matches.length > 200) {
    store.matches = store.matches.slice(0, 200);
  }

  for (const p of match.participants) {
    if (p.isAi) continue;
    const absen = (p.nomorAbsen || '').trim().toLowerCase();
    const name = p.name.trim().toLowerCase();
    let student = store.students.find(
      (s) => s.nomorAbsen.toLowerCase() === absen && s.namaLengkap.toLowerCase() === name
    );
    if (!student) {
      student = {
        id: `${absen || '0'}__${name.replace(/[^a-z0-9]/g, '_')}`,
        namaLengkap: p.name.trim().slice(0, 80),
        nomorAbsen: (p.nomorAbsen || '-').trim().slice(0, 20),
        matchesPlayed: 0,
        wins: 0,
        eliminations: 0,
        lastSeenAt: match.timestamp,
      };
      store.students.push(student);
    }
    student.matchesPlayed += 1;
    student.eliminations += p.eliminations;
    if (p.placement === 1) {
      student.wins += 1;
    }
    student.lastVehicleId = p.vehicleId as VehicleId;
    student.lastArenaId = match.arenaId as ArenaId;
    student.lastSeenAt = match.timestamp;
  }

  saveStore(store);
}

export function saveSchoolLogo(buffer: Buffer, mimeType: string): void {
  ensureDataDir();
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/jpeg'
      ? 'jpg'
      : mimeType === 'image/webp'
      ? 'webp'
      : null;

  if (!ext) {
    throw new Error('Format logo harus PNG, JPG, atau WebP.');
  }

  const store = loadStore();
  // Remove previous logo file if any
  if (store.schoolLogoFilename) {
    const prevPath = path.resolve(DATA_DIR, store.schoolLogoFilename);
    if (prevPath.startsWith(DATA_DIR + path.sep) && fs.existsSync(prevPath)) {
      fs.unlinkSync(prevPath);
    }
  }

  const filename = `school-logo.${ext}`;
  const targetPath = path.resolve(DATA_DIR, filename);
  if (!targetPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Path logo tidak valid.');
  }

  fs.writeFileSync(targetPath, buffer);
  store.schoolLogoFilename = filename;
  store.schoolLogoMime = mimeType;
  saveStore(store);
}

export function clearSchoolLogo(): void {
  const store = loadStore();
  if (store.schoolLogoFilename) {
    const prevPath = path.resolve(DATA_DIR, store.schoolLogoFilename);
    if (prevPath.startsWith(DATA_DIR + path.sep) && fs.existsSync(prevPath)) {
      fs.unlinkSync(prevPath);
    }
  }
  store.schoolLogoFilename = null;
  store.schoolLogoMime = null;
  saveStore(store);
}

export function getSchoolLogoFile(): { buffer: Buffer; mime: string } | null {
  const store = loadStore();
  if (!store.schoolLogoFilename || !store.schoolLogoMime) return null;
  const targetPath = path.resolve(DATA_DIR, store.schoolLogoFilename);
  if (!targetPath.startsWith(DATA_DIR + path.sep) || !fs.existsSync(targetPath)) {
    return null;
  }
  return {
    buffer: fs.readFileSync(targetPath),
    mime: store.schoolLogoMime,
  };
}

export function clearTeacherRecords(): void {
  const store = loadStore();
  store.students = [];
  store.matches = [];
  saveStore(store);
}
