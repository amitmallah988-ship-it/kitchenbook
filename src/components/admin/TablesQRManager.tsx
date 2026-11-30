import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, Timestamp, updateDoc, where } from 'firebase/firestore';
import { QRCodeCanvas } from 'qrcode.react';
import { AlertCircle, Download, Printer, Save } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { LIMITS } from '../../lib/validation';
import type { Order } from '../../types';

export type TableStatus = 'free' | 'occupied' | 'bill_requested';

export function TablesQRManager() {
  const { configValid, authReady, user, staffRole, settings, settingsConfigured } = useFirebase();
  const { showToast } = useToast();

  const [todayOrders, setTodayOrders] = useState<Order[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [tableCount, setTableCount] = useState<number>(settings.tableCount || 8);
  const [savingCount, setSavingCount] = useState(false);

  useEffect(() => {
    setTableCount(settings.tableCount || 8);
  }, [settings.tableCount]);

  useEffect(() => {
    if (!configValid || !db || !authReady || !user || !staffRole) return;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const q = query(
      collection(db, 'orders'),
      where('createdAt', '>=', Timestamp.fromDate(startOfToday))
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Order[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tableId: String(data.tableId ?? ''),
            uid: String(data.uid ?? ''),
            items: [],
            note: '',
            status: data.status ?? 'new',
            payMethod: data.payMethod ?? '',
            billRequested: Boolean(data.billRequested),
            createdAt: data.createdAt ?? null,
          };
        });
        setTodayOrders(list);
        setOrdersError(null);
      },
      (err) => {
        setOrdersError('Unable to sync live table occupancy.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Unable to sync live table occupancy.', 'error');
        }
      }
    );
    return () => unsub();
  }, [configValid, authReady, user, staffRole, showToast]);

  const statusByTable = useMemo(() => {
    const map = new Map<string, TableStatus>();
    for (const o of todayOrders) {
      if (o.status === 'paid') continue;
      if (o.billRequested) {
        map.set(o.tableId, 'bill_requested');
      } else if (map.get(o.tableId) !== 'bill_requested') {
        map.set(o.tableId, 'occupied');
      }
    }
    return map;
  }, [todayOrders]);

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const displayName = settings.name || 'TableOrder';

  const handleCountChange = (val: string) => {
    const num = Math.max(
      LIMITS.TABLE_COUNT_MIN,
      Math.min(LIMITS.TABLE_COUNT_MAX, Math.floor(Number(val) || 1))
    );
    setTableCount(num);
  };

  const handleSaveTableCount = async () => {
    if (!settingsConfigured) {
      showToast('Please set your Restaurant Name in Settings first.', 'info');
      return;
    }
    setSavingCount(true);
    try {
      await updateDoc(doc(db, 'settings', 'main'), {
        tableCount,
      });
      showToast(`Saved ${tableCount} tables to restaurant settings.`, 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, 'settings/main');
      } catch {
        showToast('Failed to save table count.', 'error');
      }
    } finally {
      setSavingCount(false);
    }
  };

  const handleDownloadPng = (tableNumber: number) => {
    const sourceCanvas = document.getElementById(`qr-canvas-${tableNumber}`) as HTMLCanvasElement | null;
    if (!sourceCanvas) {
      showToast('QR code is not ready yet.', 'error');
      return;
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = 480;
    exportCanvas.height = 580;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(displayName, 240, 56);

    ctx.drawImage(sourceCanvas, 65, 84, 350, 350);

    ctx.fillStyle = '#d97706';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`Table ${tableNumber}`, 240, 492);

    ctx.fillStyle = '#52525b';
    ctx.font = '16px sans-serif';
    ctx.fillText('Scan to view menu & order', 240, 532);

    const link = document.createElement('a');
    link.download = `table-${tableNumber}-qr.png`;
    link.href = exportCanvas.toDataURL('image/png');
    link.click();
  };

  const tables = Array.from({ length: tableCount }, (_, idx) => idx + 1);
  const countDirty = tableCount !== (settings.tableCount || 8);

  const summary = useMemo(() => {
    let free = 0;
    let occupied = 0;
    let billReq = 0;
    for (const num of tables) {
      const st = statusByTable.get(String(num)) ?? 'free';
      if (st === 'bill_requested') billReq += 1;
      else if (st === 'occupied') occupied += 1;
      else free += 1;
    }
    return { free, occupied, billReq };
  }, [tables, statusByTable]);

  return (
    <div className="space-y-6">
      {/* Controls & Live Table Status Summary */}
      <div className="print-hide space-y-4">
        {!settingsConfigured && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              Set and save your <strong>Restaurant Name</strong> in Settings first so QR cards show your restaurant name and table count can be saved to Firestore.
            </span>
          </div>
        )}

        {ordersError && (
          <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300">
            {ordersError}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
          <div className="space-y-1.5">
            <label
              htmlFor="table-count"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Number of Tables ({LIMITS.TABLE_COUNT_MIN}–{LIMITS.TABLE_COUNT_MAX})
            </label>
            <div className="flex items-center gap-2">
              <input
                id="table-count"
                type="number"
                min={LIMITS.TABLE_COUNT_MIN}
                max={LIMITS.TABLE_COUNT_MAX}
                value={tableCount}
                onChange={(e) => handleCountChange(e.target.value)}
                className="w-28 min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono text-sm"
              />
              <button
                type="button"
                onClick={handleSaveTableCount}
                disabled={savingCount || !countDirty || !settingsConfigured}
                className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCount ? 'Saving...' : countDirty ? 'Save Table Count' : 'Saved'}
              </button>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Target base URL: <span className="font-mono">{baseUrl}/?table=N</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print all (6 per page)
          </button>
        </div>

        {/* Live Floor Status Strip */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Free Tables</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {summary.free}
            </div>
          </div>
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Occupied</div>
            <div className="text-xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {summary.occupied}
            </div>
          </div>
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Bill Requested</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {summary.billReq}
            </div>
          </div>
        </div>
      </div>

      {/* QR Grid */}
      <div className="print-qr-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {tables.map((num) => {
          const tableUrl = `${baseUrl}/?table=${num}`;
          const st = statusByTable.get(String(num)) ?? 'free';

          return (
            <div
              key={num}
              className="print-qr-card bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col items-center text-center gap-3"
            >
              <div className="w-full flex items-center justify-between text-xs print-hide">
                <span className="text-zinc-500 dark:text-zinc-400 truncate">
                  {displayName}
                </span>
                <span
                  className={`font-semibold ${
                    st === 'bill_requested'
                      ? 'text-amber-600 dark:text-amber-400'
                      : st === 'occupied'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {st === 'bill_requested'
                    ? 'Bill requested'
                    : st === 'occupied'
                    ? 'Occupied'
                    : 'Free'}
                </span>
              </div>

              <div className="p-3 bg-white rounded-xl border border-zinc-200">
                <QRCodeCanvas
                  id={`qr-canvas-${num}`}
                  value={tableUrl}
                  size={200}
                  marginSize={1}
                  level="M"
                  style={{ width: '150px', height: '150px' }}
                />
              </div>

              <div className="space-y-0.5">
                <div className="text-base font-bold font-mono text-zinc-900 dark:text-zinc-100">
                  Table {num}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Scan to view menu & order
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadPng(num)}
                className="print-hide w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
