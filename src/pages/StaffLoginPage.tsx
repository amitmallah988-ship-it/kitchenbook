import React, { useEffect, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Lock, LogIn } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';

interface StaffLoginPageProps {
  navigate: (path: string) => void;
}

export function StaffLoginPage({ navigate }: StaffLoginPageProps) {
  const {
    configValid,
    authReady,
    user,
    staffRole,
    roleLoading,
    authError,
    clearAuthError,
    loginStaff,
    settings,
  } = useFirebase();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSetupHelp, setShowSetupHelp] = useState(false);

  // Redirect already-authenticated staff by role
  useEffect(() => {
    if (!authReady || roleLoading || !user || user.isAnonymous) return;
    if (staffRole === 'owner') {
      navigate('/staff/admin');
    } else if (staffRole === 'kitchen') {
      navigate('/staff/kitchen');
    }
  }, [authReady, roleLoading, user, staffRole, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    clearAuthError();
    setSubmitting(true);

    try {
      const role = await loginStaff(email, password);
      showToast('Signed in successfully.', 'success');
      navigate(role === 'owner' ? '/staff/admin' : '/staff/kitchen');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setErrorMsg('Invalid email or password.');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Email/Password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method.'
        );
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Sign-in failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!configValid) {
    return (
      <main className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-3">
          <h1 className="text-lg font-semibold">Firebase Config Missing</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Configure <code className="font-mono text-xs">firebase-applet-config.json</code> before signing in as staff.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full space-y-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">
              {settings.name ? `${settings.name} · Staff Portal` : 'TableOrder · Staff Portal'}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Sign in with your kitchen or owner credentials.
            </p>
          </div>

          {(errorMsg || authError) && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-800 dark:text-red-200 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>{errorMsg || authError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="staff-email" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@restaurant.com"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="staff-password" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>

        {/* Collapsible First-Time Setup Note */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSetupHelp((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
          >
            <span>First-time owner setup instructions</span>
            {showSetupHelp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showSetupHelp && (
            <div className="px-5 pb-4 pt-1 text-xs text-zinc-600 dark:text-zinc-400 space-y-2 border-t border-zinc-100 dark:border-zinc-800 leading-relaxed">
              <p>1. Enable <strong>Anonymous</strong> and <strong>Email/Password</strong> in Firebase Authentication.</p>
              <p>2. Create your owner user in <strong>Authentication → Users</strong> and copy the UID.</p>
              <p>
                3. In Firestore, create document <code className="font-mono">staff/&lt;UID&gt;</code> with{' '}
                <code className="font-mono">{`{ "role": "owner" }`}</code> (or <code className="font-mono">"kitchen"</code>).
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
