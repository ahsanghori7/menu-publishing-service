export const MenuVersionStatus = {
  Approved: 'approved',
  Draft: 'draft',
} as const;

export const Permission = {
  MenuRead: 'menu:read',
  MenuPublish: 'menu:publish',
} as const;

export const AuditAction = {
  PublicationCreated: 'publication.created',
} as const;

export const KNOWN_TENANTS = ['tenant-a', 'tenant-b'] as const;

export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;
