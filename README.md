# TableOrder — QR Restaurant Ordering System

TableOrder is a mobile-first QR ordering, live kitchen display, and owner management web app built with React, Tailwind CSS, and Firebase (Firestore + Authentication).

## First-Run Setup Guide

### 1. Configure Firebase
Your Firebase web config lives in `firebase-applet-config.json`. If moving to a different Firebase project, paste your project's `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, and `firestoreDatabaseId` into `firebase-applet-config.json`.

### 2. Enable Authentication Providers
In the **Firebase Console → Authentication → Sign-in method**, enable:
1. **Anonymous** — required so table guests can place orders and track status silently without creating an account.
2. **Email/Password** — required for kitchen staff and owner login at `/staff`.

### 3. Publish Firestore & Storage Security Rules
Deploy `firestore.rules` to your Firestore database and enable **Firebase Storage** in **Firebase Console → Storage** (`Get started`), then paste and publish `storage.rules` in **Firebase Console → Storage → Rules**.

Security guarantees:
- **Zero price tampering**: `orders` documents store only item IDs and quantities (`items: [{ id, qty }]`), never prices or totals. All totals are calculated dynamically from `menu`.
- **Role isolation**: `staff/{uid}` is read-only from clients; only users with a `staff/{uid}` document (`role: "owner"` or `"kitchen"`) can access `/staff/kitchen` or `/staff/admin`.
- **Menu image protection**: `storage.rules` allows public reads on `menu-images/{itemId}/{fileName}` and restricts uploads/replacements/deletions to authenticated `owner` accounts (with image MIME type and 5 MB size checks).
- **Review integrity**: `reviews/{orderId}` permits at most 1 review per guest's served/paid order (`hidden == false` on creation); only the owner can hide/unhide reviews.

### 4. Create the First Owner Account
1. Open **Firebase Console → Authentication → Users → Add user** and create an email/password account for the owner.
2. Copy the newly created **User UID**.
3. Open **Firebase Console → Firestore Database** (in database `ai-studio-f46f6e95-7536-4d11-b946-b54e1a0a55c9`), create a collection named `staff`, and add a document whose **Document ID** is that exact **User UID** with field:
   - `role` (string): `"owner"`
   - Also add the same `staff/{uid}` (`role: "owner"`) document in the `(default)` Firestore database so Firebase Storage's cross-service `firestore.get()` rule can verify owner uploads.
4. Sign in at `/staff` using that email and password. You will be redirected to `/staff/admin`.
5. (Optional) To add kitchen staff, repeat steps 1–3 with `role: "kitchen"`.

### 5. Configure Restaurant, Add Menu Items & Print Table QR Codes
1. Inside `/staff/admin` → **Settings**, enter your restaurant name, tagline, optional logo URL, guest WiFi credentials, Google review link, approximate prep time, and complimentary thank-you offer for guest feedback, then save.
2. Open **Menu Management** to add your real menu categories, dishes, prices, spice levels, allergen notes, and dish photos (uploaded directly to Firebase Storage).
3. Use **Overview**, **Orders History**, **Sales Analytics**, **Daily Report** (with Print / Save as PDF), and **Reviews** moderation to run operations end-to-end.
4. Deploy the app (`npm run build`) and open **Tables & QR Codes** in `/staff/admin` from your deployed domain. Set your table count, save it to Firestore, and click **Download PNG** or **Print all** (6 QR cards per page). Each QR opens `https://<your-domain>/?table=N`.
