import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';

export const errors = {
  unauthenticated: (message = 'Missing or unknown principal') =>
    new UnauthorizedException({ error: 'UNAUTHENTICATED', message }),

  forbidden: (message = 'Principal is not allowed to perform this action') =>
    new ForbiddenException({ error: 'FORBIDDEN', message }),

  validation: (message: string) => new BadRequestException({ error: 'VALIDATION_FAILED', message }),

  storeNotFound: (storeId: string) =>
    new NotFoundException({ error: 'STORE_NOT_FOUND', message: `Store ${storeId} not found` }),

  menuVersionNotFound: (menuVersionId: string) =>
    new NotFoundException({ error: 'MENU_VERSION_NOT_FOUND', message: `Menu version ${menuVersionId} not found` }),

  versionNotApproved: (menuVersionId: string) =>
    new UnprocessableEntityException({
      error: 'VERSION_NOT_APPROVED',
      message: `Menu version ${menuVersionId} is not approved and cannot be published`,
    }),

  revisionMismatch: (requested: number, actual: number) =>
    new UnprocessableEntityException({
      error: 'REVISION_MISMATCH',
      message: `Requested revision ${requested} does not match the menu version revision ${actual}`,
    }),

  staleRevision: (requested: number, current: number | null) =>
    new ConflictException({
      error: 'STALE_REVISION',
      message:
        current === null
          ? `Revision ${requested} rejected: concurrent publish detected`
          : `Revision ${requested} must be greater than current revision ${current}`,
    }),

  idempotencyKeyConflict: (key: string) =>
    new ConflictException({
      error: 'IDEMPOTENCY_KEY_CONFLICT',
      message: `Idempotency-Key ${key} was already used for a different publish request`,
    }),
};
