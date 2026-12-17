import { DataSource } from 'typeorm';
import { MenuVersionStatus } from '../domain/constants';
import { MenuVersionEntity, StoreEntity, StorePublicationEntity, PublishRequestEntity, AuditEntryEntity } from '../persistence/entities';

/** Synthetic seed data (shared store ids across tenants to demonstrate isolation). */

interface SeedMenuItem {
  sku: string;
  name: string;
  priceCents: number;
}

interface SeedVersion {
  id: string;
  revision: number;
  status: string;
  name: string;
  items: SeedMenuItem[];
}

interface SeedTenant {
  stores: { id: string; name: string }[];
  versions: SeedVersion[];
}

export const SEED_TENANTS: Readonly<Record<string, SeedTenant>> = {
  'tenant-a': {
    stores: [
      { id: 'store-001', name: 'Downtown Store (Tenant A)' },
      { id: 'store-002', name: 'Airport Store (Tenant A)' },
    ],
    versions: [
      {
        id: 'mv-a-1',
        revision: 1,
        status: MenuVersionStatus.Approved,
        name: 'Summer Menu',
        items: [
          { sku: 'A-BURGER', name: 'Classic Burger', priceCents: 900 },
          { sku: 'A-FRIES', name: 'Fries', priceCents: 350 },
        ],
      },
      {
        id: 'mv-a-2',
        revision: 2,
        status: MenuVersionStatus.Approved,
        name: 'Autumn Menu',
        items: [
          { sku: 'A-BURGER', name: 'Classic Burger', priceCents: 950 },
          { sku: 'A-SOUP', name: 'Tomato Soup', priceCents: 500 },
        ],
      },
      {
        id: 'mv-a-3',
        revision: 3,
        status: MenuVersionStatus.Approved,
        name: 'Winter Menu',
        items: [
          { sku: 'A-BURGER', name: 'Classic Burger', priceCents: 1000 },
          { sku: 'A-SOUP', name: 'Tomato Soup', priceCents: 550 },
          { sku: 'A-COCOA', name: 'Hot Cocoa', priceCents: 300 },
        ],
      },
      {
        id: 'mv-a-4',
        revision: 4,
        status: MenuVersionStatus.Draft,
        name: 'Spring Draft (not approved)',
        items: [{ sku: 'A-SALAD', name: 'Spring Salad', priceCents: 800 }],
      },
    ],
  },
  'tenant-b': {
    stores: [{ id: 'store-001', name: 'Harbour Store (Tenant B)' }],
    versions: [
      {
        id: 'mv-b-1',
        revision: 1,
        status: MenuVersionStatus.Approved,
        name: 'Coastal Summer',
        items: [{ sku: 'B-TACO', name: 'Fish Taco', priceCents: 850 }],
      },
      {
        id: 'mv-b-2',
        revision: 2,
        status: MenuVersionStatus.Approved,
        name: 'Coastal Autumn',
        items: [
          { sku: 'B-TACO', name: 'Fish Taco', priceCents: 875 },
          { sku: 'B-CHOWDER', name: 'Clam Chowder', priceCents: 600 },
        ],
      },
      {
        id: 'mv-b-3',
        revision: 3,
        status: MenuVersionStatus.Approved,
        name: 'Coastal Winter',
        items: [
          { sku: 'B-TACO', name: 'Fish Taco', priceCents: 900 },
          { sku: 'B-CHOWDER', name: 'Clam Chowder', priceCents: 650 },
        ],
      },
      {
        id: 'mv-b-4',
        revision: 4,
        status: MenuVersionStatus.Draft,
        name: 'Coastal Draft (not approved)',
        items: [{ sku: 'B-LOBSTER', name: 'Lobster Roll', priceCents: 1400 }],
      },
    ],
  },
};

export async function seedTenant(dataSource: DataSource, tenantId: string): Promise<void> {
  const tenant = SEED_TENANTS[tenantId];
  if (!tenant) {
    throw new Error(`No seed data for tenant ${tenantId}`);
  }

  await dataSource.transaction(async (manager) => {
    await manager.getRepository(AuditEntryEntity).clear();
    await manager.getRepository(PublishRequestEntity).clear();
    await manager.getRepository(StorePublicationEntity).clear();
    await manager.getRepository(MenuVersionEntity).clear();
    await manager.getRepository(StoreEntity).clear();

    await manager.getRepository(StoreEntity).insert(tenant.stores);
    await manager.getRepository(MenuVersionEntity).insert(
      tenant.versions.map((version) => ({
        id: version.id,
        revision: version.revision,
        status: version.status,
        name: version.name,
        snapshot: JSON.stringify({ name: version.name, items: version.items }),
      })),
    );
  });
}
