/** Test-only hooks for injecting failures inside the publish transaction. */
export interface PublishHooks {
  afterPublicationWrite?: (event: { storeId: string; revision: number }) => void | Promise<void>;
}

export const PUBLISH_HOOKS = 'PUBLISH_HOOKS';
