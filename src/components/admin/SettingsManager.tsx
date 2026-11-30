import React, { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { AlertCircle, BookOpen, Save } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { getSafeExternalUrl, getSafeImageUrl, LIMITS, sanitizeText } from '../../lib/validation';

export function SettingsManager() {
  const { settings, settingsConfigured, settingsLoading } = useFirebase();
  const { showToast } = useToast();

  const [name, setName] = useState(settings.name);
  const [tagline, setTagline] = useState(settings.tagline);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl);
  const [wifiName, setWifiName] = useState(settings.wifiName);
  const [wifiPass, setWifiPass] = useState(settings.wifiPass);
  const [reviewLink, setReviewLink] = useState(settings.reviewLink);
  const [prepTime, setPrepTime] = useState(settings.prepTime);
  const [prepMinsDefault, setPrepMinsDefault] = useState(String(settings.prepMinsDefault || 15));
  const [complimentaryOffer, setComplimentaryOffer] = useState(settings.complimentaryOffer);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(settings.name);
    setTagline(settings.tagline);
    setLogoUrl(settings.logoUrl);
    setWifiName(settings.wifiName);
    setWifiPass(settings.wifiPass);
    setReviewLink(settings.reviewLink);
    setPrepTime(settings.prepTime);
    setPrepMinsDefault(String(settings.prepMinsDefault || 15));
    setComplimentaryOffer(settings.complimentaryOffer);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeText(name, LIMITS.SETTINGS_NAME_MAX);
    const cleanTagline = sanitizeText(tagline, LIMITS.TAGLINE_MAX);
    const cleanLogo = logoUrl.trim().slice(0, LIMITS.IMAGE_URL_MAX);
    const cleanWifiName = sanitizeText(wifiName, LIMITS.WIFI_MAX);
    const cleanWifiPass = sanitizeText(wifiPass, LIMITS.WIFI_MAX);
    const cleanReviewLink = reviewLink.trim().slice(0, LIMITS.REVIEW_LINK_MAX);
    const cleanPrepTime = sanitizeText(prepTime, LIMITS.PREP_TIME_MAX);
    const parsedPrepMins = prepMinsDefault.trim() ? Math.round(Number(prepMinsDefault)) : 15;
    const cleanOffer = sanitizeText(complimentaryOffer, LIMITS.COMPLIMENTARY_OFFER_MAX);
    const safeTableCount = Number.isInteger(settings.tableCount)
      ? Math.min(LIMITS.TABLE_COUNT_MAX, Math.max(LIMITS.TABLE_COUNT_MIN, settings.tableCount))
      : 8;

    if (!cleanName) {
      showToast('Restaurant name is required.', 'error');
      return;
    }
    if (cleanLogo && !getSafeImageUrl(cleanLogo)) {
      showToast('Logo URL must be a valid http/https image URL.', 'error');
      return;
    }
    if (cleanReviewLink && !getSafeExternalUrl(cleanReviewLink)) {
      showToast('Google review link must begin with https:// or http://', 'error');
      return;
    }
    if (!Number.isFinite(parsedPrepMins) || parsedPrepMins < 0 || parsedPrepMins > 180) {
      showToast('Default prep minutes must be between 0 and 180.', 'error');
      return;
    }

    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'main'), {
        name: cleanName,
        tagline: cleanTagline,
        logoUrl: cleanLogo,
        wifiName: cleanWifiName,
        wifiPass: cleanWifiPass,
        reviewLink: cleanReviewLink,
        prepTime: cleanPrepTime,
        prepMinsDefault: parsedPrepMins,
        complimentaryOffer: cleanOffer,
        tableCount: safeTableCount,
      });
      showToast('Restaurant settings saved.', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'settings/main');
      } catch {
        showToast('Failed to save settings.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {!settingsLoading && !settingsConfigured && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">Complete your restaurant setup</p>
            <p className="text-xs mt-0.5 text-amber-800 dark:text-amber-300">
              Enter your restaurant name and details below, then save settings to activate your live customer menu and QR cards.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4"
      >
        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Restaurant Settings
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="set-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Restaurant Name
            </label>
            <input
              id="set-name"
              type="text"
              required
              maxLength={LIMITS.SETTINGS_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your restaurant name"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="set-tagline" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Tagline
            </label>
            <input
              id="set-tagline"
              type="text"
              maxLength={LIMITS.TAGLINE_MAX}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Cuisine style or short tagline (optional)"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="set-logo" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Logo URL (optional)
            </label>
            <input
              id="set-logo"
              type="text"
              maxLength={LIMITS.IMAGE_URL_MAX}
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="set-wifi-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Guest WiFi Name (SSID)
            </label>
            <input
              id="set-wifi-name"
              type="text"
              maxLength={LIMITS.WIFI_MAX}
              value={wifiName}
              onChange={(e) => setWifiName(e.target.value)}
              placeholder="Guest WiFi network name"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="set-wifi-pass" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Guest WiFi Password
            </label>
            <input
              id="set-wifi-pass"
              type="text"
              maxLength={LIMITS.WIFI_MAX}
              value={wifiPass}
              onChange={(e) => setWifiPass(e.target.value)}
              placeholder="Optional"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="set-prep" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Prep Time Display Text
            </label>
            <input
              id="set-prep"
              type="text"
              maxLength={LIMITS.PREP_TIME_MAX}
              value={prepTime}
              onChange={(e) => setPrepTime(e.target.value)}
              placeholder="e.g. 15–20 mins"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="set-prep-mins" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Default Prep Countdown (mins)
            </label>
            <input
              id="set-prep-mins"
              type="number"
              min={0}
              max={180}
              value={prepMinsDefault}
              onChange={(e) => setPrepMinsDefault(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="set-review" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Google Review Link
            </label>
            <input
              id="set-review"
              type="url"
              maxLength={LIMITS.REVIEW_LINK_MAX}
              value={reviewLink}
              onChange={(e) => setReviewLink(e.target.value)}
              placeholder="https://g.page/r/..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="set-offer" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Complimentary Thank-You Message (shown after in-app feedback)
            </label>
            <input
              id="set-offer"
              type="text"
              maxLength={LIMITS.COMPLIMENTARY_OFFER_MAX}
              value={complimentaryOffer}
              onChange={(e) => setComplimentaryOffer(e.target.value)}
              placeholder="Optional thank-you note shown with feedback coupon"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
            />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* In-App Owner Setup Checklist */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          Owner Setup Checklist
        </div>
        <ul className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 list-disc list-inside leading-relaxed">
          <li>
            <strong>Authentication:</strong> In Firebase Console → Authentication → Sign-in method, ensure both{' '}
            <em>Anonymous</em> (for table guests) and <em>Email/Password</em> (for staff) are enabled.
          </li>
          <li>
            <strong>Security Rules:</strong> Deploy <code className="font-mono">firestore.rules</code> and <code className="font-mono">storage.rules</code> so guests can only read their own orders and only the owner can edit menu, images, and settings.
          </li>
          <li>
            <strong>Add Menu Items:</strong> Open the <em>Menu Management</em> tab to create your categories, dishes, prices, spice levels, and photos.
          </li>
          <li>
            <strong>Print Table QRs:</strong> Open <em>Tables &amp; QR Codes</em> after deploying your app URL to configure your table count and print or download QR cards.
          </li>
        </ul>
      </section>
    </div>
  );
}
