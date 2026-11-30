/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * TESTING CHECKLIST:
 * 1. Unauthenticated user cannot open /staff/kitchen or /staff/admin.
 *    -> Verified via StaffGuard redirecting to /staff and Firestore rules requiring isStaff()/isOwner().
 * 2. A customer cannot edit menu, prices or order status.
 *    -> Verified via firestore.rules: menu/settings writes require isOwner(); customer order update allows only billRequested & payMethod.
 * 3. Order appears on the kitchen screen instantly, with sound & overdue prep warning.
 *    -> Verified via KitchenView onSnapshot subscription + Web Audio playOrderChime() + overdue timer badge.
 * 4. Status change on kitchen screen updates the customer's tracker live with Ready/Served alerts.
 *    -> Verified via CustomerPage onSnapshot listener feeding OrderTracker + banner/toast/vibration/chime.
 * 5. Sold-out item cannot be ordered.
 *    -> Verified via MenuItemCard disabled controls when !item.available + live cart availability pruning.
 * 6. Order document contains no price fields.
 *    -> Verified via CustomerPage orderPayload storing only { tableId, uid, items: [{ id, qty }], note, status, payMethod, billRequested, createdAt } and enforced by firestore.rules hasOnly().
 * 7. Cooldowns work for orders and waiter calls.
 *    -> Verified via 60s ORDER_COOLDOWN_MS and 120s WAITER_CALL_COOLDOWN_MS persisted in localStorage with live countdowns.
 * 8. QR for Table N opens the customer page with that table number.
 *    -> Verified via TablesQRManager encoding window.location.origin + '/?table=' + N and CustomerPage parseTableParam().
 * 9. Rating popup opens after order reaches served/paid, 1 review per order, coupon shown for ANY rating, Google review button always shown.
 *    -> Verified via ReviewModal keyed on reviews/{orderId} (Firestore rule enforces own served/paid order + 1 doc per orderId), couponCode & Google link shown regardless of star rating.
 * 10. Hidden reviews disappear from guest view.
 *    -> Verified via ReviewsManager toggling hidden: true and FirebaseContext filtering publicReviews with where('hidden', '==', false) + firestore.rules check.
 */

import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider } from './context/FirebaseContext';
import { ToastProvider } from './context/ToastContext';
import { CustomerPage } from './pages/CustomerPage';
import { StaffLoginPage } from './pages/StaffLoginPage';
import { KitchenPage } from './pages/KitchenPage';
import { AdminPage } from './pages/AdminPage';

function normalizePath(rawPath: string): string {
  const cleaned = rawPath.replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    normalizePath(window.location.pathname)
  );

  // Automatic Light/Dark mode synced with system prefers-color-scheme
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = (dark: boolean) => {
      document.documentElement.classList.toggle('dark', dark);
    };
    applyTheme(media.matches);
    const onChange = (e: MediaQueryListEvent) => applyTheme(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    const target = normalizePath(nextPath);
    if (normalizePath(window.location.pathname) !== target) {
      window.history.pushState(null, '', nextPath);
    }
    setPathname(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const renderRoute = () => {
    if (pathname === '/staff') {
      return <StaffLoginPage navigate={navigate} />;
    }
    if (pathname === '/staff/kitchen') {
      return <KitchenPage navigate={navigate} />;
    }
    if (pathname === '/staff/admin') {
      return <AdminPage navigate={navigate} />;
    }
    return <CustomerPage />;
  };

  return (
    <ErrorBoundary>
      <ToastProvider>
        <FirebaseProvider>{renderRoute()}</FirebaseProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
