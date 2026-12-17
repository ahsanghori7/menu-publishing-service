import { Module } from '@nestjs/common';
import { PublicationController } from './publication.controller';
import { PublicationService } from './publication.service';
import { PUBLISH_HOOKS } from './publish-hooks';
import { TENANT_DATA_DIR, TenantDatabases } from '../persistence/tenant-databases';
import * as path from 'path';

@Module({
  controllers: [PublicationController],
  providers: [
    {
      provide: TENANT_DATA_DIR,
      useFactory: () => process.env.TENANT_DATA_DIR ?? path.join(process.cwd(), 'data'),
    },
    TenantDatabases,
    { provide: PUBLISH_HOOKS, useValue: {} },
    PublicationService,
  ],
  exports: [PublicationService, TenantDatabases],
})
export class PublishingModule {}
