import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { TestAuthGuard } from '../auth/test-auth.guard';
import { CurrentPrincipal, Principal } from '../auth/principal';
import { IDEMPOTENCY_KEY_MAX_LENGTH } from '../domain/constants';
import { errors } from '../domain/errors';
import { PublicationService, PublishInput } from './publication.service';

@Controller('stores/:storeId')
@UseGuards(TestAuthGuard)
export class PublicationController {
  constructor(private readonly publications: PublicationService) {}

  @Post('menu-publications')
  @HttpCode(201)
  async publish(
    @CurrentPrincipal() principal: Principal,
    @Param('storeId') storeId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const key = validateIdempotencyKey(idempotencyKey);
    const input = validatePublishBody(body);
    const result = await this.publications.publish(principal, storeId, key, input);
    response.status(result.replayed ? 200 : 201);
    return result;
  }

  @Get('menu/current')
  async current(@CurrentPrincipal() principal: Principal, @Param('storeId') storeId: string) {
    return this.publications.readCurrent(principal, storeId);
  }
}

function validateIdempotencyKey(value: string | undefined): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    throw errors.validation(`Idempotency-Key header is required (1-${IDEMPOTENCY_KEY_MAX_LENGTH} characters)`);
  }
  return value;
}

function validatePublishBody(body: unknown): PublishInput {
  const candidate = (body ?? {}) as Record<string, unknown>;
  const { menuVersionId, revision } = candidate;
  if (typeof menuVersionId !== 'string' || menuVersionId.trim().length === 0 || menuVersionId.length > 64) {
    throw errors.validation('menuVersionId must be a non-empty string of at most 64 characters');
  }
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) {
    throw errors.validation('revision must be a positive integer');
  }
  return { menuVersionId, revision };
}
