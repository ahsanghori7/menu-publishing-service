import { Column, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('stores')
export class StoreEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;
}

@Entity('menu_versions')
export class MenuVersionEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'integer' })
  revision!: number;

  @Column({ type: 'varchar', length: 32 })
  status!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'text' })
  snapshot!: string;
}

@Entity('store_publications')
export class StorePublicationEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  storeId!: string;

  @Column({ type: 'varchar', length: 64 })
  menuVersionId!: string;

  @Column({ type: 'integer' })
  revision!: number;

  @Column({ type: 'text' })
  snapshot!: string;

  @Column({ type: 'varchar', length: 64 })
  menuName!: string;

  @Column({ type: 'datetime' })
  publishedAt!: Date;

  @Column({ type: 'varchar', length: 64 })
  publishedBy!: string;
}

@Entity('publish_requests')
@Unique('uq_publish_requests_store_key', ['storeId', 'idempotencyKey'])
export class PublishRequestEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 64 })
  storeId!: string;

  @Column({ type: 'varchar', length: 128 })
  idempotencyKey!: string;

  @Column({ type: 'varchar', length: 64 })
  menuVersionId!: string;

  @Column({ type: 'integer' })
  revision!: number;

  @Column({ type: 'datetime' })
  publishedAt!: Date;

  @Column({ type: 'varchar', length: 64 })
  publishedBy!: string;
}

@Entity('audit_entries')
@Index('ix_audit_store', ['storeId'])
export class AuditEntryEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 64 })
  action!: string;

  @Column({ type: 'varchar', length: 64 })
  storeId!: string;

  @Column({ type: 'varchar', length: 64 })
  menuVersionId!: string;

  @Column({ type: 'integer' })
  revision!: number;

  @Column({ type: 'varchar', length: 64 })
  actorId!: string;

  @Column({ type: 'datetime' })
  createdAt!: Date;
}

export const ENTITIES = [
  StoreEntity,
  MenuVersionEntity,
  StorePublicationEntity,
  PublishRequestEntity,
  AuditEntryEntity,
];
