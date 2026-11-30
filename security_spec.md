# TableOrder Security Specification

## 1. Data Invariants
1. **Zero Price Tampering**: `orders/{orderId}` documents MUST only store `{ tableId, uid, items: [{ id, qty }], note, status, payMethod, billRequested, createdAt }`. Any `price`, `total`, or extra shadow field is rejected.
2. **Staff Role Isolation**: `staff/{uid}` is read-only from clients and only readable by the matching `request.auth.uid`. No client can self-assign `owner` or `kitchen`.
3. **Strict Order Creation**: Customers can only create orders with `uid == request.auth.uid`, `status == "new"`, `billRequested == false`, `payMethod == ""`, `createdAt == request.time`, `items.size()` between 1 and 30, and valid `tableId`.
4. **Action-Scoped Customer Order Updates**: Customers can only update their own unpaid orders, and ONLY the fields `billRequested` (to `true`) and `payMethod` (to `"cash"` or `"counter"`).
5. **Kitchen vs Owner Separation**: `isKitchen()` can read/update only `orders` (`status` field ONLY, never `billRequested` or `payMethod`) and read/update `calls` (`done` field ONLY). `isKitchen()` CANNOT read `settings/main` (blocking WiFi credentials and restaurant settings), CANNOT read hidden reviews, and CANNOT write `menu`, `settings`, `reviews`, or delete any document. Only `isOwner()` can write `menu`, `settings`, `reviews.hidden`, update `billRequested`/`payMethod`, and delete records.
6. **Waiter Call Integrity**: Customers can only create calls with `done == false`, `createdAt == request.time`, and valid `tableId`. Customers cannot read, list, or resolve calls.
7. **Review Integrity & Moderation**: Reviews are keyed at `reviews/{orderId}` (enforcing max 1 review per order). Customers can create a review ONLY for their own order in status `"served"` or `"paid"`, with `hidden == false`, `rating` int 1–5, `comment <= 300`, and `createdAt == request.time`. Public reads only return `hidden == false`. Only `isOwner()` can read hidden reviews, toggle `hidden`, or delete reviews.

## 2. Adversarial Security Payloads
1. **Price Tampering on Order Create**: `{ tableId: "5", uid: "<caller>", items: [{ id: "m1", qty: 1 }], note: "", status: "new", payMethod: "", billRequested: false, createdAt: serverTime, total: 1 }` -> `PERMISSION_DENIED`
2. **Order Spoofing Another UID**: `{ tableId: "5", uid: "victim-uid", items: [{ id: "m1", qty: 1 }], note: "", status: "new", payMethod: "", billRequested: false, createdAt: serverTime }` -> `PERMISSION_DENIED`
3. **Order Status Skipping on Create**: `{ tableId: "5", uid: "<caller>", items: [{ id: "m1", qty: 1 }], note: "", status: "paid", payMethod: "", billRequested: false, createdAt: serverTime }` -> `PERMISSION_DENIED`
4. **Client Timestamp Forgery**: `{ tableId: "5", uid: "<caller>", items: [{ id: "m1", qty: 1 }], note: "", status: "new", payMethod: "", billRequested: false, createdAt: "2020-01-01T00:00:00Z" }` -> `PERMISSION_DENIED`
5. **Oversized Order Cart (>30 items)**: `items` array with 31 entries -> `PERMISSION_DENIED`
6. **Customer Updating Order Status**: Customer updates own order `{ status: "served" }` -> `PERMISSION_DENIED`
7. **Customer Reading Another Table's Order**: Customer A reads or lists Customer B's order -> `PERMISSION_DENIED`
8. **Self-Assigned Owner Role**: Any user creates `/staff/<callerUid>` with `{ role: "owner" }` -> `PERMISSION_DENIED`
9. **Kitchen Modifying Menu Prices**: Kitchen staff updates `/menu/item1` `{ price: 1 }` -> `PERMISSION_DENIED`
10. **Customer Creating Pre-Done Waiter Call**: `{ tableId: "5", done: true, createdAt: serverTime }` -> `PERMISSION_DENIED`
11. **ID Poisoning**: Creating `/orders/<150-char-invalid-id!>` -> `PERMISSION_DENIED`
12. **Customer Deleting Paid Order**: Customer deletes `/orders/<ownOrderId>` -> `PERMISSION_DENIED`
13. **Review on Unserved Order**: Customer creates `/reviews/<ownNewOrderId>` when order status is `"new"` -> `PERMISSION_DENIED`
14. **Duplicate Review / Wrong Order Owner**: Customer creates `/reviews/<otherUidOrderId>` or updates existing `/reviews/<ownOrderId>` -> `PERMISSION_DENIED`
15. **Non-Owner Hiding/Unhiding Review**: Customer or kitchen staff updates `/reviews/<orderId>` `{ hidden: true }` -> `PERMISSION_DENIED`
16. **Kitchen Reading Settings / WiFi Credentials**: Kitchen staff gets `/settings/main` -> `PERMISSION_DENIED`
17. **Kitchen Modifying Bill Payment Details**: Kitchen staff updates `/orders/<orderId>` `{ billRequested: true, payMethod: "cash" }` -> `PERMISSION_DENIED`
18. **Kitchen Uploading Menu Image to Storage**: Kitchen staff writes `/menu-images/<itemId>/photo.webp` -> `storage/unauthorized`
