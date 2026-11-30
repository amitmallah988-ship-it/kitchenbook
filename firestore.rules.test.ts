/**
 * Security Rules Verification Suite (Dirty Dozen Payloads)
 * Designed to run with @firebase/rules-unit-testing against Firestore Emulator.
 */
import { describe, it } from 'node:test';

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Price tampering shadow field on order create',
    collection: 'orders',
    action: 'create',
    actor: 'customerA',
    payload: { tableId: '5', uid: 'customerA', items: [{ id: 'm1', qty: 1 }], note: '', status: 'new', payMethod: '', billRequested: false, total: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Order UID spoofing',
    collection: 'orders',
    action: 'create',
    actor: 'customerA',
    payload: { tableId: '5', uid: 'customerB', items: [{ id: 'm1', qty: 1 }], note: '', status: 'new', payMethod: '', billRequested: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Order status shortcutting to paid on create',
    collection: 'orders',
    action: 'create',
    actor: 'customerA',
    payload: { tableId: '5', uid: 'customerA', items: [{ id: 'm1', qty: 1 }], note: '', status: 'paid', payMethod: '', billRequested: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Client-forged createdAt timestamp',
    collection: 'orders',
    action: 'create',
    actor: 'customerA',
    payload: { tableId: '5', uid: 'customerA', items: [{ id: 'm1', qty: 1 }], note: '', status: 'new', payMethod: '', billRequested: false, createdAt: new Date(0) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Oversized items list (>30)',
    collection: 'orders',
    action: 'create',
    actor: 'customerA',
    payload: { tableId: '5', uid: 'customerA', items: Array.from({ length: 31 }, (_, i) => ({ id: `m${i}`, qty: 1 })), note: '', status: 'new', payMethod: '', billRequested: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Customer escalating own order status',
    collection: 'orders',
    action: 'update',
    actor: 'customerA',
    payload: { status: 'served' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Customer reading another customer order',
    collection: 'orders',
    action: 'get',
    actor: 'customerA',
    targetUid: 'customerB',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Privilege escalation via /staff write',
    collection: 'staff',
    action: 'create',
    actor: 'customerA',
    payload: { role: 'owner' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Kitchen staff editing menu price',
    collection: 'menu',
    action: 'update',
    actor: 'kitchenStaff',
    payload: { price: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Waiter call created with done=true',
    collection: 'calls',
    action: 'create',
    actor: 'customerA',
    payload: { tableId: '5', done: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. ID poisoning on orders path',
    collection: 'orders',
    action: 'create',
    actor: 'customerA',
    docId: 'invalid!id_' + 'a'.repeat(140),
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Customer deleting an order',
    collection: 'orders',
    action: 'delete',
    actor: 'customerA',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '13. Customer submitting review on unserved order',
    collection: 'reviews',
    action: 'create',
    actor: 'customerA',
    payload: { orderId: 'newOrderA', uid: 'customerA', tableId: '5', rating: 5, tags: [], comment: '', couponCode: 'TBL5-ABCD', hidden: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '14. Customer submitting review with hidden=true or reading hidden review',
    collection: 'reviews',
    action: 'create',
    actor: 'customerA',
    payload: { orderId: 'servedOrderA', uid: 'customerA', tableId: '5', rating: 1, tags: [], comment: 'test', couponCode: 'TBL5-ABCD', hidden: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '15. Non-owner attempting to moderate review visibility',
    collection: 'reviews',
    action: 'update',
    actor: 'kitchenStaff',
    payload: { hidden: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '16. Kitchen staff attempting to read settings/main (WiFi credentials)',
    collection: 'settings',
    action: 'get',
    actor: 'kitchenStaff',
    docId: 'main',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '17. Kitchen staff attempting to modify bill payment fields on order',
    collection: 'orders',
    action: 'update',
    actor: 'kitchenStaff',
    payload: { billRequested: true, payMethod: 'cash' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '18. Kitchen staff attempting to delete a waiter call',
    collection: 'calls',
    action: 'delete',
    actor: 'kitchenStaff',
    expected: 'PERMISSION_DENIED',
  },
];

describe('TableOrder Security Spec', () => {
  it('defines all 18 adversarial payloads', () => {
    if (DIRTY_DOZEN_CASES.length !== 18) {
      throw new Error('Expected 18 security test cases');
    }
  });
});
