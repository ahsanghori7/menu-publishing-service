import { Principal } from './principal';

/** Test auth fixtures only — not a production identity provider. */
export const TEST_PRINCIPALS: Readonly<Record<string, Principal>> = {
  'fr-a-admin': {
    id: 'fr-a-admin',
    tenantId: 'tenant-a',
    displayName: 'Franchisor admin (tenant A)',
    permissions: ['menu:read', 'menu:publish'],
    storeIds: '*',
  },
  'reader-a-001': {
    id: 'reader-a-001',
    tenantId: 'tenant-a',
    displayName: 'Store reader store-001 (tenant A)',
    permissions: ['menu:read'],
    storeIds: ['store-001'],
  },
  'outsider-a': {
    id: 'outsider-a',
    tenantId: 'tenant-a',
    displayName: 'Unauthorized tenant member (tenant A)',
    permissions: [],
    storeIds: [],
  },
  'fr-b-admin': {
    id: 'fr-b-admin',
    tenantId: 'tenant-b',
    displayName: 'Franchisor admin (tenant B)',
    permissions: ['menu:read', 'menu:publish'],
    storeIds: '*',
  },
  'reader-b-001': {
    id: 'reader-b-001',
    tenantId: 'tenant-b',
    displayName: 'Store reader store-001 (tenant B)',
    permissions: ['menu:read'],
    storeIds: ['store-001'],
  },
};
