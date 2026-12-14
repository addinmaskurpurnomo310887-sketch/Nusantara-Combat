import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Users,
  Trophy,
  Swords,
  Image as ImageIcon,
  Upload,
  Trash2,
  RefreshCw,
  Download,
  ShieldAlert,
} from 'lucide-react';
import { TeacherDashboardData } from '../../types/game';
import { ARENAS } from '../../data/arenas';
import { VEHICLES } from '../../data/vehicles';
import {
  closeTeacherRoom,
  deleteSchoolLogo,
  fetchTeacherDashboard,
  resetTeacherRecords,
  uploadSchoolLogo,
} from '../../services/api';
import {
  clearFirestoreTeacherRecords,
  syncTeacherDashboardWithFirestore,
} from '../../services/firestoreSync';
import { SchoolLogo } from '../common/SchoolLogo';

interface TeacherDashboardProps {
  token: string;
  firebaseUser: User | null;
  logoVersion: number;
  onLogoUpdated: () => void;
  onLogout: () => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  token,
  firebaseUser,
  logoVersion,
  onLogoUpdated,
  onLogout,
}) => {
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [tab, setTab] = useState<'students' | 'matches' | 'rooms' | 'logo'>('students');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = (await fetchTeacherDashboard(token)) as TeacherDashboardData;
      if (firebaseUser) {
        const synced = await syncTeacherDashboardWithFirestore(
          firebaseUser,
          res.students,
          res.matches
        );
        res.students = synced.students;
        res.matches = synced.matches;
        res.stats.totalStudents = synced.students.length;
        res.stats.totalMatches = synced.matches.length;
      }
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [token, firebaseUser]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Ukuran file maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        setError('');
        setStatusMsg('Mengunggah logo resmi sekolah...');
        await uploadSchoolLogo(token, String(reader.result));
        onLogoUpdated();
        setStatusMsg('Logo resmi SDN Paluhombo 02 berhasil diperbarui tanpa perubahan komposisi.');
        await loadData();
      } catch (err) {
        setStatusMsg('');
        setError(err instanceof Error ? err.message : 'Gagal mengunggah logo.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = async () => {
    try {
      await deleteSchoolLogo(token);
      onLogoUpdated();
      setStatusMsg('Logo dikembalikan ke lencana default.');
      await loadData();
    } catch {
      setError('Gagal menghapus logo.');
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const header = 'Nama Lengkap,Nomor Absen,Total Main,Menang,Eliminasi\n';
    const rows = data.students
      .map((s) => `"${s.namaLengkap.replace(/"/g, '""')}","${s.nomorAbsen}",${s.matchesPlayed},${s.wins},${s.eliminations}`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rekap-nusantara-combat-sdn-paluhombo-02.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#0b1120] text-slate-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0f172a] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <SchoolLogo version={logoVersion} className="h-10 w-10" />
          <div>
            <h1 className="text-sm font-black tracking-wide text-white uppercase sm:text-base">
              Dashboard Guru — Nusantara Combat
            </h1>
            <p className="text-[11px] text-amber-400">SDN Paluhombo 02 Edition</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-black text-slate-950 uppercase"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-300">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
            {statusMsg}
          </div>
        )}

        {loading && !data ? (
          <div className="py-12 text-center text-sm text-slate-400">Memuat data dashboard guru...</div>
        ) : data ? (
          <div className="mx-auto max-w-6xl space-y-5">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <KpiCard icon={<Users className="h-5 w-5 text-sky-400" />} label="Siswa Terdaftar" value={data.stats.totalStudents} />
              <KpiCard icon={<Swords className="h-5 w-5 text-amber-400" />} label="Total Pertandingan" value={data.stats.totalMatches} />
              <KpiCard icon={<Trophy className="h-5 w-5 text-emerald-400" />} label="Ruang Aktif" value={data.stats.activeRooms} />
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-3.5">
                <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  Arena Terpopuler
                </div>
                <div className="mt-1.5 truncate text-sm font-black text-amber-300">
                  {data.stats.topArena}
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'students', label: 'Siswa & Peringkat' },
                  { id: 'matches', label: 'Riwayat Pertandingan' },
                  { id: 'rooms', label: 'Ruang Multiplayer' },
                  { id: 'logo', label: 'Logo Sekolah Resmi' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id as typeof tab)}
                    className={`rounded-lg px-3.5 py-2 text-xs font-black uppercase transition ${
                      tab === t.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {tab === 'students' && data.students.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Reset Data
                </button>
              </div>
            </div>

            {/* Tab: Students */}
            {tab === 'students' && (
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0f172a]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-900/70 text-[10px] text-slate-400 uppercase">
                    <tr>
                      <th className="px-4 py-3">No. Absen</th>
                      <th className="px-4 py-3">Nama Lengkap</th>
                      <th className="px-4 py-3 text-right">Main</th>
                      <th className="px-4 py-3 text-right">Menang</th>
                      <th className="px-4 py-3 text-right">Eliminasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.students.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          Belum ada siswa yang masuk.
                        </td>
                      </tr>
                    ) : (
                      data.students.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-mono font-bold text-amber-400 tabular-nums">
                            {s.nomorAbsen}
                          </td>
                          <td className="px-4 py-2.5 font-bold text-white">{s.namaLengkap}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.matchesPlayed}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-400 tabular-nums">
                            {s.wins}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-400 tabular-nums">
                            {s.eliminations}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: Match History */}
            {tab === 'matches' && (
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0f172a]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-900/70 text-[10px] text-slate-400 uppercase">
                    <tr>
                      <th className="px-4 py-3">Waktu</th>
                      <th className="px-4 py-3">Arena</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3">Pemenang</th>
                      <th className="px-4 py-3 text-right">Durasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.matches.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          Belum ada riwayat pertandingan.
                        </td>
                      </tr>
                    ) : (
                      data.matches.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-2.5 text-slate-300">
                            {new Date(m.timestamp).toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-2.5 font-bold text-white">
                            {ARENAS[m.arenaId]?.name || m.arenaId}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                m.mode === 'multiplayer_ffa'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {m.mode === 'multiplayer_ffa' ? 'Multiplayer FFA' : 'Solo vs AI'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-bold text-emerald-300">
                            {m.winnerName} ({VEHICLES[m.winnerVehicleId]?.name || m.winnerVehicleId})
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {m.durationSec}d
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: Active Multiplayer Rooms */}
            {tab === 'rooms' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.rooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f172a] p-4"
                  >
                    <div>
                      <div className="text-sm font-black text-white">{r.name}</div>
                      <div className="text-xs text-slate-400">
                        {ARENAS[r.arenaId]?.name} · {r.playerCount}/{r.maxPlayers} Pemain · Status:{' '}
                        <span className="font-bold text-amber-300 uppercase">{r.status}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await closeTeacherRoom(token, r.id);
                        await loadData();
                      }}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300"
                    >
                      Tutup / Reset
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Tab: Official School Logo Upload */}
            {tab === 'logo' && (
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-[#0f172a] p-5 md:grid-cols-2">
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/60 p-6">
                  <SchoolLogo version={logoVersion} className="h-32 w-32" />
                  <p className="mt-3 text-center text-xs text-slate-400">
                    Pratinjau tampilan asli logo tanpa modifikasi gambar, tulisan, maupun komposisi.
                  </p>
                </div>

                <div className="flex flex-col justify-center space-y-3">
                  <div className="flex items-center gap-2 text-amber-400">
                    <ImageIcon className="h-5 w-5" />
                    <h3 className="text-sm font-black uppercase">
                      Unggah Logo Asli SDN Paluhombo 02
                    </h3>
                  </div>
                  <p className="text-xs text-slate-300">
                    Unggah file PNG, JPG, atau WebP resmi logo SDN Paluhombo 02 (maksimal 2 MB). File akan langsung ditampilkan persis sesuai aslinya di halaman utama dan header aplikasi.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 uppercase hover:bg-amber-400">
                      <Upload className="h-4 w-4" />
                      <span>Pilih File Logo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoFile}
                        className="hidden"
                      />
                    </label>
                    {data.hasCustomLogo && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveLogo()}
                        className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-300"
                      >
                        Hapus Logo Kustom
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>

      {/* Confirmation Modal for Reset */}
      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/40 bg-[#0f172a] p-5 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
            <h3 className="mt-2 text-base font-black text-white uppercase">
              Hapus Semua Rekap Nilai?
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Seluruh daftar siswa dan riwayat pertandingan akan dihapus permanen.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await resetTeacherRecords(token);
                  if (firebaseUser) {
                    await clearFirestoreTeacherRecords();
                  }
                  setConfirmReset(false);
                  await loadData();
                }}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-black text-white"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const KpiCard: React.FC<{ icon: React.ReactNode; label: string; value: number }> = ({
  icon,
  label,
  value,
}) => (
  <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-3.5">
    <div className="flex items-center justify-between">
      <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">{label}</span>
      {icon}
    </div>
    <div className="mt-1.5 font-mono text-2xl font-black text-white tabular-nums">{value}</div>
  </div>
);
