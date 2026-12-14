import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { loadStore, saveStore } from './storage';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function hashPassword(password: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function getTeacherAuthStatus(): {
  configuredViaEnv: boolean;
  requiresClaim: boolean;
} {
  const envCode = (process.env.TEACHER_ACCESS_CODE || '').trim();
  if (envCode.length > 0) {
    return { configuredViaEnv: true, requiresClaim: false };
  }
  const store = loadStore();
  return {
    configuredViaEnv: false,
    requiresClaim: !store.teacherPasswordHash,
  };
}

export function claimInitialTeacherPassword(password: string): boolean {
  const envCode = (process.env.TEACHER_ACCESS_CODE || '').trim();
  if (envCode.length > 0) {
    return false;
  }
  const store = loadStore();
  if (store.teacherPasswordHash) {
    return false;
  }
  store.teacherPasswordHash = hashPassword(password);
  saveStore(store);
  return true;
}

export function verifyTeacherCredential(password: string): boolean {
  const envCode = (process.env.TEACHER_ACCESS_CODE || '').trim();
  if (envCode.length > 0) {
    const a = Buffer.from(password);
    const b = Buffer.from(envCode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const store = loadStore();
  if (!store.teacherPasswordHash) {
    return false;
  }
  return verifyPasswordHash(password, store.teacherPasswordHash);
}

export function issueTeacherToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'teacher',
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyTeacherToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'teacher' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireTeacherAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi guru diperlukan.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!verifyTeacherToken(token)) {
    res.status(401).json({ error: 'Sesi guru tidak valid atau sudah berakhir.' });
    return;
  }
  next();
}
