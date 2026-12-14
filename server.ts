import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import {
  claimInitialTeacherPassword,
  getTeacherAuthStatus,
  issueTeacherToken,
  requireTeacherAuth,
  verifyTeacherCredential,
} from './server/auth';
import {
  clearSchoolLogo,
  clearTeacherRecords,
  getSchoolLogoFile,
  loadStore,
  recordMatchResult,
  saveSchoolLogo,
  upsertStudentLogin,
} from './server/storage';
import { MultiplayerRoomManager } from './server/multiplayer';
import { MatchRecord, TeacherDashboardData } from './src/types/game';
import { ARENAS } from './src/data/arenas';

const PORT = 3000;

function detectImageMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF .... WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '3mb' }));

  const server = http.createServer(app);
  const roomManager = new MultiplayerRoomManager(server);

  // Student login
  app.post('/api/student/login', (req, res) => {
    const namaLengkap = String(req.body?.namaLengkap || '').trim();
    const nomorAbsen = String(req.body?.nomorAbsen || '').trim();
    if (namaLengkap.length < 2 || nomorAbsen.length < 1) {
      res.status(400).json({ error: 'Nama lengkap dan nomor absen wajib diisi.' });
      return;
    }
    const student = upsertStudentLogin(namaLengkap, nomorAbsen);
    res.json({ student });
  });

  // Record solo match result
  app.post('/api/matches', (req, res) => {
    const body = req.body as Partial<MatchRecord> | undefined;
    if (!body || !body.arenaId || !body.winnerName || !Array.isArray(body.participants)) {
      res.status(400).json({ error: 'Data pertandingan tidak lengkap.' });
      return;
    }
    const record: MatchRecord = {
      id: String(body.id || Date.now()),
      timestamp: new Date().toISOString(),
      arenaId: body.arenaId,
      mode: body.mode === 'multiplayer_ffa' ? 'multiplayer_ffa' : 'solo_ai',
      winnerName: String(body.winnerName).slice(0, 80),
      winnerAbsen: body.winnerAbsen ? String(body.winnerAbsen).slice(0, 20) : undefined,
      winnerVehicleId: body.winnerVehicleId || 'kijang_tempur',
      winnerEliminations: Math.max(0, Math.round(Number(body.winnerEliminations) || 0)),
      playerCount: Number(body.playerCount) || 1,
      aiCount: Number(body.aiCount) || 0,
      durationSec: Math.max(1, Math.round(Number(body.durationSec) || 1)),
      participants: body.participants.slice(0, 12).map((p) => {
        const placement = Math.max(1, Math.round(Number(p.placement) || 1));
        return {
          name: String(p.name || 'Pemain').slice(0, 80),
          nomorAbsen: p.nomorAbsen ? String(p.nomorAbsen).slice(0, 20) : undefined,
          vehicleId: p.vehicleId || 'kijang_tempur',
          isAi: Boolean(p.isAi),
          eliminations: Math.max(0, Math.round(Number(p.eliminations) || 0)),
          survivedSec: Math.max(0, Math.round(Number(p.survivedSec) || 0)),
          placement,
          defeated: typeof p.defeated === 'boolean' ? p.defeated : placement !== 1,
        };
      }),
    };
    recordMatchResult(record);
    res.json({ ok: true, record });
  });

  // Public school logo endpoint
  app.get('/api/school-logo', (_req, res) => {
    const logo = getSchoolLogoFile();
    if (!logo) {
      res.status(404).json({ error: 'Logo belum diunggah.' });
      return;
    }
    res.setHeader('Content-Type', logo.mime);
    res.setHeader('Cache-Control', 'no-cache');
    res.send(logo.buffer);
  });

  // Public rooms summary
  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.getRoomSummaries() });
  });

  // Teacher auth status
  app.get('/api/teacher/status', (_req, res) => {
    res.json(getTeacherAuthStatus());
  });

  // First-run teacher passcode claim (only when TEACHER_ACCESS_CODE unset & unclaimed)
  app.post('/api/teacher/claim', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Kata sandi guru minimal 6 karakter.' });
      return;
    }
    const ok = claimInitialTeacherPassword(passcode);
    if (!ok) {
      res.status(409).json({ error: 'Akun guru sudah diklaim atau dikonfigurasi di server.' });
      return;
    }
    const token = issueTeacherToken();
    res.json({ token });
  });

  // Teacher login via passcode
  app.post('/api/teacher/login', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    if (!verifyTeacherCredential(passcode)) {
      res.status(401).json({ error: 'Kode akses guru salah.' });
      return;
    }
    const token = issueTeacherToken();
    res.json({ token });
  });

  // Teacher login via Firebase Google Auth ID Token
  app.post('/api/teacher/google-login', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Token Google tidak ditemukan.' });
      return;
    }
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { apiKey?: string };
      if (!cfg.apiKey) {
        res.status(500).json({ error: 'Konfigurasi Firebase belum tersedia.' });
        return;
      }
      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'Verifikasi akun Google guru gagal.' });
        return;
      }
      const data = (await verifyRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean }>;
      };
      const user = data.users?.[0];
      if (!user || !user.emailVerified || user.email !== 'addinpurnomo18@guru.sd.belajar.id') {
        res.status(403).json({ error: 'Akun Google ini tidak terdaftar sebagai guru pengawas.' });
        return;
      }
      const token = issueTeacherToken();
      res.json({ token });
    } catch {
      res.status(500).json({ error: 'Gagal memverifikasi sesi Google guru.' });
    }
  });

  // Teacher Dashboard protected endpoints
  app.get('/api/teacher/dashboard', requireTeacherAuth, (_req, res) => {
    const store = loadStore();
    const arenaCounts = new Map<string, number>();
    for (const m of store.matches) {
      arenaCounts.set(m.arenaId, (arenaCounts.get(m.arenaId) || 0) + 1);
    }
    let topArenaId = 'alun_alun';
    let topCount = -1;
    for (const [k, v] of arenaCounts.entries()) {
      if (v > topCount) {
        topCount = v;
        topArenaId = k;
      }
    }
    const topArenaName = ARENAS[topArenaId as keyof typeof ARENAS]?.name || 'Alun-Alun Paluhombo';

    const data: TeacherDashboardData = {
      stats: {
        totalStudents: store.students.length,
        totalMatches: store.matches.length,
        multiplayerMatches: store.matches.filter((m) => m.mode === 'multiplayer_ffa').length,
        soloMatches: store.matches.filter((m) => m.mode === 'solo_ai').length,
        activeRooms: roomManager.getRoomSummaries().filter((r) => r.playerCount > 0).length,
        topArena: topArenaName,
      },
      students: [...store.students].sort((a, b) => b.wins - a.wins || b.eliminations - a.eliminations),
      matches: store.matches.slice(0, 50),
      rooms: roomManager.getRoomSummaries(),
      hasCustomLogo: Boolean(store.schoolLogoFilename),
    };
    res.json(data);
  });

  app.post('/api/teacher/logo', requireTeacherAuth, (req, res) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Format gambar tidak valid. Gunakan PNG, JPG, atau WebP.' });
      return;
    }
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran logo maksimal 2 MB.' });
      return;
    }
    const detectedMime = detectImageMime(buffer);
    if (!detectedMime) {
      res.status(400).json({ error: 'Isi file gambar tidak valid.' });
      return;
    }
    saveSchoolLogo(buffer, detectedMime);
    res.json({ ok: true });
  });

  app.delete('/api/teacher/logo', requireTeacherAuth, (_req, res) => {
    clearSchoolLogo();
    res.json({ ok: true });
  });

  app.post('/api/teacher/rooms/:roomId/close', requireTeacherAuth, (req, res) => {
    const roomId = String(req.params.roomId || '');
    const closed = roomManager.closeRoom(roomId);
    res.json({ ok: closed });
  });

  app.post('/api/teacher/reset', requireTeacherAuth, (_req, res) => {
    clearTeacherRecords();
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Nusantara Combat server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
