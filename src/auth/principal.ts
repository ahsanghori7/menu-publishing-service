import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface Principal {
  readonly id: string;
  readonly tenantId: string;
  readonly displayName: string;
  readonly permissions: readonly string[];
  readonly storeIds: readonly string[] | '*';
}

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  return ctx.switchToHttp().getRequest().principal as Principal;
});
