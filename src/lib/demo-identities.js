// Only these synthetic seed identities may appear in the public demo menu.
export const demoAdminId = 'fbde0000-0000-4000-8000-000000000001';
const identity = (key, role, slot, id) => ({
  key, role, identifier: `${key}@fieldbridge.example`,
  phone: '0170009' + String(slot).padStart(4, '0'),
  ...(id ? { id } : {}),
});
const market = (prefix, role, count, start) => Array.from({ length: count }, (_, index) =>
  identity(prefix + (index + 1), role, start + index,
    'fbde1000-0000-4000-8000-' + String(start + index).padStart(12, '0')));

export const demoIdentities = [
  ...Array.from({ length: 5 }, (_, index) => identity('farmer' + (index + 1), 'farmer', 11 + index)),
  ...['buyer', 'wholesale', 'pending', 'rejected'].map((key, index) => identity(key, 'buyer', 21 + index)),
  ...market('market-farmer', 'farmer', 18, 101),
  ...market('market-buyer', 'buyer', 6, 201),
  ...market('local-buyer', 'buyer', 18, 301),
  identity('admin', 'admin', 1, demoAdminId),
];
