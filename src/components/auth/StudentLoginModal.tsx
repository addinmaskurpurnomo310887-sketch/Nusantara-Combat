import React, { useState } from 'react';
import { UserCheck, X, ArrowRight } from 'lucide-react';
import { StudentSession } from '../../types/game';
import { loginStudent } from '../../services/api';
import { audioEngine } from '../../audio/AudioEngine';

interface StudentLoginModalProps {
  onClose: () => void;
  onSuccess: (student: StudentSession) => void;
}

export const StudentLoginModal: React.FC<StudentLoginModalProps> = ({
  onClose,
  onSuccess,
}) => {
  const [namaLengkap, setNamaLengkap] = useState('');
  const [nomorAbsen, setNomorAbsen] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (namaLengkap.trim().length < 2 || nomorAbsen.trim().length < 1) {
      setError('Mohon isi Nama Lengkap dan Nomor Absen.');
      return;
    }
    setLoading(true);
    try {
      audioEngine.playUiClick();
      const student = await loginStudent(namaLengkap, nomorAbsen);
      onSuccess(student);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-[#0f172a] p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black tracking-wide text-white uppercase">
                Login Siswa
              </h2>
              <p className="text-xs text-slate-400">SDN Paluhombo 02</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold tracking-wider text-slate-300 uppercase">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold tracking-wider text-slate-300 uppercase">
              Nomor Absen
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={20}
              value={nomorAbsen}
              onChange={(e) => setNomorAbsen(e.target.value)}
              placeholder="Contoh: 12"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-black tracking-wider text-slate-950 uppercase transition hover:bg-amber-400 disabled:opacity-60"
          >
            <span>{loading ? 'Memproses...' : 'Masuk ke Garasi'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
