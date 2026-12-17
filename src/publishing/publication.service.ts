import { Inject, Injectable, Optional } from '@nestjs/common';
import { AuditAction, MenuVersionStatus } from '../domain/constants';
import { errors } from '../domain/errors';
import { canPublishToStore, canReadStore } from '../auth/access-policy';
import { Principal } from '../auth/principal';
import { KeyedLock } from '../persistence/keyed-lock';
import {
  AuditEntryEntity,
  MenuVersionEntity,
  PublishRequestEntity,
  StoreEntity,
  StorePublicationEntity,
} from '../persistence/entities';
import { TenantDatabases } from '../persistence/tenant-databases';
import { PUBLISH_HOOKS, PublishHooks } from './publish-hooks';

export interface PublishInput {
  menuVersionId: string;
  revision: number;
}

export interface PublishResult {
  storeId: string;
  revision: number;
  menuVersionId: string;
  publishedAt: string;
  replayed: boolean;
}

export interface CurrentPublication {
  storeId: string;
  publication: {
    revision: number;
    menuVersionId: string;
    publishedAt: string;
    snapshot: unknown;
  } | null;
}

@Injectable()
export class PublicationService {
  private readonly locks = new KeyedLock();

  constructor(
    private readonly tenants: TenantDatabases,
    @Optional() @Inject(PUBLISH_HOOKS) private readonly hooks: PublishHooks = {},
  ) {}

  async publish(
    principal: Principal,
    storeId: string,
    idempotencyKey: string,
    input: PublishInput,
  ): Promise<PublishResult> {
    if (!canPublishToStore(principal, storeId)) {
      throw errors.forbidden('Publishing requires menu:publish permission and access to this store');
    }
    const dataSource = await this.tenants.forTenant(principal.tenantId);

    return this.locks.run(`${principal.tenantId}:${storeId}`, () =>
      dataSource.transaction(async (manager) => {
        const requests = manager.getRepository(PublishRequestEntity);
        const prior = await requests.findOne({ where: { storeId, idempotencyKey } });
        if (prior) {
          if (prior.menuVersionId !== input.menuVersionId || prior.revision !== input.revision) {
            throw errors.idempotencyKeyConflict(idempotencyKey);
          }
          return this.toResult(prior.storeId, prior.revision, prior.menuVersionId, prior.publishedAt, true);
        }

        const store = await manager.getRepository(StoreEntity).findOne({ where: { id: storeId } });
        if (!store) {
          throw errors.storeNotFound(storeId);
        }

        const version = await manager
          .getRepository(MenuVersionEntity)
          .findOne({ where: { id: input.menuVersionId } });
        if (!version) {
          throw errors.menuVersionNotFound(input.menuVersionId);
        }
        if (version.status !== MenuVersionStatus.Approved) {
          throw errors.versionNotApproved(version.id);
        }
        if (version.revision !== input.revision) {
          throw errors.revisionMismatch(input.revision, version.revision);
        }

        const publications = manager.getRepository(StorePublicationEntity);
        const current = await publications.findOne({ where: { storeId } });
        if (current && input.revision <= current.revision) {
          throw errors.staleRevision(input.revision, current.revision);
        }

        const publishedAt = new Date();
        const row = {
          menuVersionId: version.id,
          revision: version.revision,
          snapshot: version.snapshot,
          menuName: version.name,
          publishedAt,
          publishedBy: principal.id,
        };

        if (current) {
          const updated = await manager
            .createQueryBuilder()
            .update(StorePublicationEntity)
            .set(row)
            .where('storeId = :storeId', { storeId })
            .andWhere('revision < :revision', { revision: input.revision })
            .execute();
          if (!updated.affected) {
            throw errors.staleRevision(input.revision, current.revision);
          }
        } else {
          await publications.insert({ storeId, ...row });
        }

        await this.hooks.afterPublicationWrite?.({ storeId, revision: input.revision });

        await requests.insert({
          storeId,
          idempotencyKey,
          menuVersionId: version.id,
          revision: version.revision,
          publishedAt,
          publishedBy: principal.id,
        });

        await manager.getRepository(AuditEntryEntity).insert({
          action: AuditAction.PublicationCreated,
          storeId,
          menuVersionId: version.id,
          revision: version.revision,
          actorId: principal.id,
          createdAt: publishedAt,
        });

        return this.toResult(storeId, version.revision, version.id, publishedAt, false);
      }),
    );
  }

  async readCurrent(principal: Principal, storeId: string): Promise<CurrentPublication> {
    if (!canReadStore(principal, storeId)) {
      throw errors.forbidden('Reading this store requires menu:read permission and access to this store');
    }
    const dataSource = await this.tenants.forTenant(principal.tenantId);
    const store = await dataSource.getRepository(StoreEntity).findOne({ where: { id: storeId } });
    if (!store) {
      throw errors.storeNotFound(storeId);
    }
    const publication = await dataSource
      .getRepository(StorePublicationEntity)
      .findOne({ where: { storeId } });
    if (!publication) {
      return { storeId, publication: null };
    }
    return {
      storeId,
      publication: {
        revision: publication.revision,
        menuVersionId: publication.menuVersionId,
        publishedAt: publication.publishedAt.toISOString(),
        snapshot: JSON.parse(publication.snapshot),
      },
    };
  }

  private toResult(
    storeId: string,
    revision: number,
    menuVersionId: string,
    publishedAt: Date,
    replayed: boolean,
  ): PublishResult {
    return { storeId, revision, menuVersionId, publishedAt: publishedAt.toISOString(), replayed };
  }
}
