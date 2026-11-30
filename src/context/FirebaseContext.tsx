import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigValid,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import { LIMITS } from '../lib/validation';
import type { MenuItem, RestaurantSettings, Review, ReviewTag, SpiceLevel, StaffRole } from '../types';

export const EMPTY_SETTINGS: RestaurantSettings = {
  name: '',
  tagline: '',
  logoUrl: '',
  wifiName: '',
  wifiPass: '',
  reviewLink: '',
  prepTime: '',
  prepMinsDefault: 15,
  complimentaryOffer: '',
  tableCount: 8,
};

interface FirebaseContextValue {
  configValid: boolean;
  connectionOffline: boolean;
  user: User | null;
  authReady: boolean;
  staffRole: StaffRole | null;
  roleLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  menu: MenuItem[];
  menuById: Map<string, MenuItem>;
  menuLoading: boolean;
  menuError: string | null;
  settings: RestaurantSettings;
  settingsConfigured: boolean;
  settingsLoading: boolean;
  settingsError: string | null;
  publicReviews: Review[];
  reviewsLoading: boolean;
  reviewsError: string | null;
  ensureCustomerAuth: () => Promise<void>;
  loginStaff: (email: string, password: string) => Promise<StaffRole>;
  logout: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function parseSpiceLevel(raw: unknown): SpiceLevel {
  if (raw === 'mild' || raw === 'medium' || raw === 'hot') return raw;
  return '';
}

function parseTableCount(raw: unknown): number {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= LIMITS.TABLE_COUNT_MIN && num <= LIMITS.TABLE_COUNT_MAX) {
    return num;
  }
  return 8;
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const configValid = isFirebaseConfigValid();
  const [connectionOffline, setConnectionOffline] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!configValid);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [settings, setSettings] = useState<RestaurantSettings>(EMPTY_SETTINGS);
  const [settingsConfigured, setSettingsConfigured] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [publicReviews, setPublicReviews] = useState<Review[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);

  useEffect(() => {
    if (!configValid) return;
    testFirestoreConnection().then(({ offline }) => {
      setConnectionOffline(offline);
    });
  }, [configValid]);

  // Listen to Firebase Auth state and resolve staff role if non-anonymous
  useEffect(() => {
    if (!configValid || !auth) return;

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser || nextUser.isAnonymous) {
        setStaffRole(null);
        setRoleLoading(false);
        return;
      }

      setRoleLoading(true);
      const staffPath = `staff/${nextUser.uid}`;
      try {
        const staffSnap = await getDoc(doc(db, 'staff', nextUser.uid));
        if (staffSnap.exists()) {
          const role = staffSnap.data()?.role;
          if (role === 'owner' || role === 'kitchen') {
            setStaffRole(role);
            setAuthError(null);
          } else {
            setStaffRole(null);
            setAuthError('Access denied: this account does not have a valid staff role.');
            await signOut(auth);
          }
        } else {
          setStaffRole(null);
          setAuthError('Access denied: this account does not have a staff role record.');
          await signOut(auth);
        }
      } catch (err) {
        setStaffRole(null);
        setAuthError('Unable to verify staff permissions. Please try again.');
        console.error('Failed to verify staff role:', err);
        if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
          try {
            handleFirestoreError(err, OperationType.GET, staffPath);
          } catch {
            // Logged by handleFirestoreError
          }
        }
      } finally {
        setRoleLoading(false);
      }
    });

    return () => unsub();
  }, [configValid]);

  // Subscribe to public menu collection once auth state settles
  useEffect(() => {
    if (!configValid || !db || !authReady) {
      if (!configValid) setMenuLoading(false);
      return;
    }

    setMenuLoading(true);
    const unsub = onSnapshot(
      collection(db, 'menu'),
      (snap) => {
        const items: MenuItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ''),
            category: String(data.category ?? 'Mains'),
            price: Number(data.price ?? 0),
            description: String(data.description ?? ''),
            isVeg: Boolean(data.isVeg),
            available: Boolean(data.available),
            imageUrl: String(data.imageUrl ?? ''),
            spiceLevel: parseSpiceLevel(data.spiceLevel),
            bestseller: Boolean(data.bestseller),
            prepMins: Number.isFinite(Number(data.prepMins)) ? Number(data.prepMins) : 0,
            allergens: String(data.allergens ?? ''),
          };
        });
        items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
        setMenu(items);
        setMenuError(null);
        setMenuLoading(false);
      },
      (err) => {
        setMenuLoading(false);
        setMenuError('Unable to load menu. Please check your connection.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'menu');
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady]);

  // Subscribe to public settings/main document (blocked for kitchen role so kitchen never accesses settings/WiFi)
  useEffect(() => {
    if (!configValid || !db || !authReady || roleLoading || staffRole === 'kitchen') {
      if (!configValid || staffRole === 'kitchen') {
        setSettings(EMPTY_SETTINGS);
        setSettingsConfigured(false);
        setSettingsError(null);
        setSettingsLoading(false);
      }
      return;
    }

    setSettingsLoading(true);
    const unsub = onSnapshot(
      doc(db, 'settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const cleanName = String(data.name ?? '').trim();
          setSettings({
            name: cleanName,
            tagline: String(data.tagline ?? ''),
            logoUrl: String(data.logoUrl ?? ''),
            wifiName: String(data.wifiName ?? ''),
            wifiPass: String(data.wifiPass ?? ''),
            reviewLink: String(data.reviewLink ?? ''),
            prepTime: String(data.prepTime ?? ''),
            prepMinsDefault: Number.isFinite(Number(data.prepMinsDefault))
              ? Number(data.prepMinsDefault)
              : EMPTY_SETTINGS.prepMinsDefault,
            complimentaryOffer: String(data.complimentaryOffer ?? ''),
            tableCount: parseTableCount(data.tableCount),
          });
          setSettingsConfigured(cleanName.length > 0);
        } else {
          setSettings(EMPTY_SETTINGS);
          setSettingsConfigured(false);
        }
        setSettingsError(null);
        setSettingsLoading(false);
      },
      (err) => {
        setSettingsLoading(false);
        setSettingsError('Unable to load restaurant details. Please check your connection.');
        try {
          handleFirestoreError(err, OperationType.GET, 'settings/main');
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, roleLoading, staffRole]);

  // Subscribe to visible (non-hidden) guest reviews (skip for kitchen role)
  useEffect(() => {
    if (!configValid || !db || !authReady || roleLoading || staffRole === 'kitchen') {
      if (!configValid || staffRole === 'kitchen') {
        setPublicReviews([]);
        setReviewsError(null);
        setReviewsLoading(false);
      }
      return;
    }

    const reviewsQuery = query(collection(db, 'reviews'), where('hidden', '==', false));
    const unsub = onSnapshot(
      reviewsQuery,
      (snap) => {
        const list: Review[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            orderId: String(data.orderId ?? d.id),
            uid: String(data.uid ?? ''),
            tableId: String(data.tableId ?? ''),
            rating: Number(data.rating ?? 5),
            tags: Array.isArray(data.tags) ? (data.tags as ReviewTag[]) : [],
            comment: String(data.comment ?? ''),
            couponCode: String(data.couponCode ?? ''),
            hidden: Boolean(data.hidden),
            createdAt: data.createdAt ?? null,
          };
        });
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });
        setPublicReviews(list);
        setReviewsError(null);
        setReviewsLoading(false);
      },
      (err) => {
        setReviewsLoading(false);
        setReviewsError('Unable to load guest reviews right now.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, roleLoading, staffRole]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const ensureCustomerAuth = useCallback(async () => {
    if (!configValid || !auth || !authReady) return;
    if (auth.currentUser) {
      setAuthError(null);
      return;
    }
    try {
      await signInAnonymously(auth);
      setAuthError(null);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        setAuthError(
          'Anonymous sign-in is disabled in Firebase Console. Enable Authentication → Sign-in method → Anonymous so table guests can order without logging in.'
        );
      } else {
        setAuthError('Could not initialize guest session. Please refresh and try again.');
      }
    }
  }, [configValid, authReady]);

  const loginStaff = useCallback(
    async (email: string, password: string): Promise<StaffRole> => {
      if (!configValid || !auth || !db) {
        throw new Error('Firebase configuration is missing.');
      }

      setAuthError(null);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const staffSnap = await getDoc(doc(db, 'staff', cred.user.uid));

      if (!staffSnap.exists()) {
        const msg = 'Access denied: this account does not have a staff role record.';
        setAuthError(msg);
        await signOut(auth);
        throw new Error(msg);
      }

      const role = staffSnap.data()?.role;
      if (role !== 'owner' && role !== 'kitchen') {
        const msg = 'Access denied: unrecognized staff role.';
        setAuthError(msg);
        await signOut(auth);
        throw new Error(msg);
      }

      setStaffRole(role);
      setAuthError(null);
      return role;
    },
    [configValid]
  );

  const logout = useCallback(async () => {
    if (!auth) return;
    setAuthError(null);
    await signOut(auth);
    setStaffRole(null);
  }, []);

  const menuById = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const item of menu) {
      map.set(item.id, item);
    }
    return map;
  }, [menu]);

  const value: FirebaseContextValue = {
    configValid,
    connectionOffline,
    user,
    authReady,
    staffRole,
    roleLoading,
    authError,
    clearAuthError,
    menu,
    menuById,
    menuLoading,
    menuError,
    settings,
    settingsConfigured,
    settingsLoading,
    settingsError,
    publicReviews,
    reviewsLoading,
    reviewsError,
    ensureCustomerAuth,
    loginStaff,
    logout,
  };

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used within FirebaseProvider');
  }
  return ctx;
}
