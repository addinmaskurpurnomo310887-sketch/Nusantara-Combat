import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ShieldCheck, Lock, X, KeyRound } from 'lucide-react';
import {
  AuthStatusResponse,
  claimTeacherPasscode,
  exchangeGoogleTeacherToken,
  getTeacherAuthStatus,
  loginTeacher,
} from '../../services/api';
import { auth, googleProvider } from '../../firebase';
import { verifyTeacherAdminAccess } from '../../services/firestoreSync';
import { audioEngine } from '../../audio/AudioEngine';

interface TeacherLoginModalProps {
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export const TeacherLoginModal: React.FC<TeacherLoginModalProps> = ({
  onClose,
  onAuthenticated,
}) => {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void getTeacherAuthStatus()
      .then(setStatus)
      .catch(() => setError('Gagal memeriksa status autentikasi guru.'));
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      audioEngine.playUiClick();
      const cred = await signInWithPopup(auth, googleProvider);
      const allowed = await verifyTeacherAdminAccess(cred.user);
      if (!allowed) {
        await signOut(auth);
        throw new Error('Akun Google ini tidak terdaftar sebagai guru pengawas SDN Paluhombo 02.');
      }
      const idToken = await cred.user.getIdToken();
      const serverToken = await exchangeGoogleTeacherToken(idToken);
      onAuthenticated(serverToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login Google guru gagal.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      audioEngine.playUiClick();
      if (status?.requiresClaim) {
        if (passcode.trim().length < 6) {
          throw new Error('Kata sandi guru minimal 6 karakter.');
        }
        if (passcode !== confirmPasscode) {
          throw new Error('Konfirmasi kata sandi tidak cocok.');
        }
        const token = await claimTeacherPasscode(passcode.trim());
        onAuthenticated(token);
      } else {
        const token = await loginTeacher(passcode);
        onAuthenticated(token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi guru gagal.');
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
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black tracking-wide text-white uppercase">
                Autentikasi Guru
              </h2>
              <p className="text-xs text-slate-400">Dashboard Pengawas SDN Paluhombo 02</p>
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

        <div className="mt-4 space-y-4">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-3 text-sm font-black text-slate-900 shadow transition hover:bg-slate-100 disabled:opacity-60"
          >
            <span>Masuk dengan Akun Google Guru</span>
          </button>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-800" />
            <span className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              Atau Kode Akses Server
            </span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>
        </div>

        {!status ? (
          <div className="py-5 text-center text-xs text-slate-400">
            Memeriksa status keamanan server...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-3">
            {status.requiresClaim && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                Belum ada kode akses lokal terdaftar. Buat kata sandi guru pertama atau gunakan Akun Google Guru di atas.
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold tracking-wider text-slate-300 uppercase">
                {status.requiresClaim ? 'Buat Kode Akses Guru' : 'Kode Akses Guru'}
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-500" />
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pr-3.5 pl-9 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {status.requiresClaim && (
              <div>
                <label className="block text-[11px] font-bold tracking-wider text-slate-300 uppercase">
                  Konfirmasi Kode Akses
                </label>
                <div className="relative mt-1">
                  <KeyRound className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-500" />
                  <input
                    type="password"
                    required
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Ulangi kode akses"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pr-3.5 pl-9 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black tracking-wider text-slate-950 uppercase transition hover:bg-amber-400 disabled:opacity-60"
            >
              {loading
                ? 'Memverifikasi...'
                : status.requiresClaim
                ? 'Simpan & Buka Dashboard'
                : 'Masuk dengan Kode Akses'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
