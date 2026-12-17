import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { errors } from '../domain/errors';
import { TEST_PRINCIPALS } from './test-principals';

/** Test stub: Authorization Bearer <principal id> → fixture principal. */
@Injectable()
export class TestAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const header: string = request.headers?.authorization ?? '';
    const match = /^Bearer\s+(\S+)$/.exec(header);
    if (!match) {
      throw errors.unauthenticated();
    }
    const principal = TEST_PRINCIPALS[match[1]];
    if (!principal) {
      throw errors.unauthenticated();
    }
    request.principal = principal;
    return true;
  }
}
