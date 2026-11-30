import React, { useEffect } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import type { StaffRole } from '../types';

interface StaffGuardProps {
  allowedRoles: StaffRole[];
  navigate: (path: string) => void;
  children: React.ReactNode;
}

export function StaffGuard({ allowedRoles, navigate, children }: StaffGuardProps) {
  const { authReady, user, staffRole, roleLoading, logout } = useFirebase();

  const shouldRedirectOwnerToAdmin =
    authReady &&
    !roleLoading &&
    staffRole === 'owner' &&
    !allowedRoles.includes('owner');

  const isUnauthorized =
    authReady &&
    !roleLoading &&
    (!user || user.isAnonymous || !staffRole || !allowedRoles.includes(staffRole));

  useEffect(() => {
    if (!authReady || roleLoading) return;
    if (!user || user.isAnonymous || !staffRole) {
      navigate('/staff');
      return;
    }
    // Owners opening /staff/kitchen are redirected directly to the owner dashboard
    if (staffRole === 'owner' && !allowedRoles.includes('owner')) {
      navigate('/staff/admin');
    }
  }, [authReady, roleLoading, user, staffRole, allowedRoles, navigate]);

  if (!authReady || roleLoading || shouldRedirectOwnerToAdmin) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-3">
          <div className="h-6 w-40 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mx-auto" />
          <div className="h-32 bg-zinc-200 dark:bg-zinc-800 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (isUnauthorized) {
    const isKitchenDeniedAdmin = staffRole === 'kitchen' && !allowedRoles.includes('kitchen');
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 text-center">
          <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold">
            {isKitchenDeniedAdmin ? 'Access Denied' : 'Access Restricted'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {isKitchenDeniedAdmin
              ? 'Your kitchen staff account does not have permission to access the Owner Dashboard.'
              : 'Please sign in with an authorized staff account to continue.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            {staffRole === 'kitchen' && (
              <button
                type="button"
                onClick={() => navigate('/staff/kitchen')}
                className="flex-1 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors"
              >
                Go to Kitchen Display
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                if (user && !user.isAnonymous && !staffRole) {
                  await logout();
                }
                navigate('/staff');
              }}
              className="flex-1 min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-medium transition-colors"
            >
              Staff Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
