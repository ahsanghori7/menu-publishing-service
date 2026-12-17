import { Permission } from '../domain/constants';
import { Principal } from './principal';

export function isStoreInScope(principal: Principal, storeId: string): boolean {
  return principal.storeIds === '*' || principal.storeIds.includes(storeId);
}

export function canPublishToStore(principal: Principal, storeId: string): boolean {
  return principal.permissions.includes(Permission.MenuPublish) && isStoreInScope(principal, storeId);
}

export function canReadStore(principal: Principal, storeId: string): boolean {
  return principal.permissions.includes(Permission.MenuRead) && isStoreInScope(principal, storeId);
}
