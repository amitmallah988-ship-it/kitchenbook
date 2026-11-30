import { Copy, Users } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';

export function StaffInstructions() {
  const { user, staffRole } = useFirebase();
  const { showToast } = useToast();

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      showToast('UID copied to clipboard.', 'success');
    } catch {
      showToast('Unable to copy UID.', 'info');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Users className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Adding Kitchen & Owner Staff Accounts
          </h3>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          For strict security, staff roles cannot be created or edited from the browser. New staff accounts are provisioned directly from your Firebase Console in two steps:
        </p>

        <ol className="space-y-3 text-sm text-zinc-700 dark:text-zinc-300 list-decimal list-inside">
          <li className="leading-relaxed">
            Open <strong>Firebase Console → Authentication → Users</strong> and click{' '}
            <strong>Add user</strong>. Enter the staff member’s email and password, then copy their generated{' '}
            <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
              User UID
            </code>
            .
          </li>
          <li className="leading-relaxed">
            Open <strong>Firestore Database → staff</strong> collection and click{' '}
            <strong>Add document</strong>.
          </li>
          <li className="leading-relaxed">
            Set the <strong>Document ID</strong> to the copied User UID, and add a string field{' '}
            <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
              role
            </code>{' '}
            with value{' '}
            <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
              kitchen
            </code>{' '}
            (kitchen display only) or{' '}
            <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
              owner
            </code>{' '}
            (full dashboard).
          </li>
        </ol>
      </div>

      {user && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Signed in as {user.email} · Role: <span className="font-semibold capitalize">{staffRole}</span>
            </div>
            <div className="font-mono text-xs text-zinc-800 dark:text-zinc-200 truncate">
              UID: {user.uid}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyUid}
            className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy UID
          </button>
        </div>
      )}
    </div>
  );
}
