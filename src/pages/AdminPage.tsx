import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  ChefHat,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  QrCode,
  Settings,
  Star,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { StaffGuard } from '../components/StaffGuard';
import { KitchenView } from '../components/kitchen/KitchenView';
import { OwnerOverview } from '../components/admin/OwnerOverview';
import { OrdersHistory } from '../components/admin/OrdersHistory';
import { MenuManager } from '../components/admin/MenuManager';
import { TablesQRManager } from '../components/admin/TablesQRManager';
import { SalesAnalytics } from '../components/admin/SalesAnalytics';
import { DailyReport } from '../components/admin/DailyReport';
import { ReviewsManager } from '../components/admin/ReviewsManager';
import { StaffInstructions } from '../components/admin/StaffInstructions';
import { SettingsManager } from '../components/admin/SettingsManager';
import { useFirebase } from '../context/FirebaseContext';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'history'
  | 'menu'
  | 'tables'
  | 'sales'
  | 'report'
  | 'reviews'
  | 'staff'
  | 'settings';

const TABS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Live Orders', icon: ChefHat },
  { id: 'history', label: 'Orders History', icon: History },
  { id: 'menu', label: 'Menu Management', icon: UtensilsCrossed },
  { id: 'tables', label: 'Tables & QR Codes', icon: QrCode },
  { id: 'sales', label: 'Sales Analytics', icon: BarChart3 },
  { id: 'report', label: 'Daily Report', icon: FileText },
  { id: 'reviews', label: 'Reviews', icon: Star },
  { id: 'staff', label: 'Staff', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface AdminPageProps {
  navigate: (path: string) => void;
}

export function AdminPage({ navigate }: AdminPageProps) {
  const { settings, settingsConfigured, settingsLoading, logout } = useFirebase();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  const handleLogout = async () => {
    await logout();
    navigate('/staff');
  };

  return (
    <StaffGuard allowedRoles={['owner']} navigate={navigate}>
      <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col">
        {/* Top Header */}
        <header className="print-hide sticky top-0 z-30 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display font-bold text-base sm:text-lg truncate">
                {settings.name || 'TableOrder'}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                · Owner Dashboard
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Horizontal Tab Strip */}
          <div className="lg:hidden border-t border-zinc-200 dark:border-zinc-800 px-4 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Main Workspace: Desktop Sidebar + Viewport */}
        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex gap-6">
          <aside className="print-hide hidden lg:block w-56 shrink-0">
            <nav aria-label="Owner Navigation" className="sticky top-20 space-y-1">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full min-h-[42px] px-3.5 rounded-xl text-sm font-medium flex items-center gap-2.5 transition-colors text-left whitespace-nowrap ${
                      active
                        ? 'bg-amber-600 text-white'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="flex-1 min-w-0 space-y-5">
            {!settingsLoading && !settingsConfigured && activeTab !== 'settings' && (
              <div className="print-hide rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">Restaurant profile setup required</p>
                    <p className="text-amber-800 dark:text-amber-300 mt-0.5">
                      Configure your restaurant name and guest details in Settings so customers can access the live menu.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Open Settings
                </button>
              </div>
            )}

            {activeTab === 'overview' && (
              <div className="space-y-8">
                <OwnerOverview />
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Live Kitchen &amp; Table Queue
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      Open full screen queue →
                    </button>
                  </div>
                  <KitchenView isOwnerView />
                </div>
              </div>
            )}
            {activeTab === 'orders' && <KitchenView isOwnerView />}
            {activeTab === 'history' && <OrdersHistory />}
            {activeTab === 'menu' && <MenuManager />}
            {activeTab === 'tables' && <TablesQRManager />}
            {activeTab === 'sales' && <SalesAnalytics />}
            {activeTab === 'report' && <DailyReport />}
            {activeTab === 'reviews' && <ReviewsManager />}
            {activeTab === 'staff' && <StaffInstructions />}
            {activeTab === 'settings' && <SettingsManager />}
          </main>
        </div>
      </div>
    </StaffGuard>
  );
}
