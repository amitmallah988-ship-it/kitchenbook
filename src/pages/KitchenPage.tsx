import { ChefHat, LogOut } from 'lucide-react';
import { StaffGuard } from '../components/StaffGuard';
import { KitchenView } from '../components/kitchen/KitchenView';
import { useFirebase } from '../context/FirebaseContext';

interface KitchenPageProps {
  navigate: (path: string) => void;
}

export function KitchenPage({ navigate }: KitchenPageProps) {
  const { logout } = useFirebase();

  const handleLogout = async () => {
    await logout();
    navigate('/staff');
  };

  return (
    <StaffGuard allowedRoles={['kitchen']} navigate={navigate}>
      <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <ChefHat className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex items-baseline gap-2">
                <span className="font-display font-bold text-base sm:text-lg truncate">
                  Kitchen Display
                </span>
                <span className="hidden sm:inline text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  · Live Order Queue
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
          <KitchenView />
        </main>
      </div>
    </StaffGuard>
  );
}
