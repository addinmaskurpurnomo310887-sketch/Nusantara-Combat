import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Terjadi gangguan sinkronisasi data.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-dvh w-screen flex-col items-center justify-center bg-[#0b1120] p-6 text-center text-slate-100">
          <ShieldAlert className="h-12 w-12 text-rose-400" />
          <h2 className="mt-3 text-lg font-black uppercase">Terjadi Kesalahan Aplikasi</h2>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            Silakan muat ulang halaman atau hubungi guru pengawas jika masalah berlanjut.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-5 flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black text-slate-950 uppercase"
          >
            <RotateCcw className="h-4 w-4" />
            Muat Ulang Tampilan
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
