import { TEST_PRINCIPALS } from './test-principals';
import { canPublishToStore, canReadStore } from './access-policy';

describe('access policy', () => {
  const franchisor = TEST_PRINCIPALS['fr-a-admin'];
  const reader = TEST_PRINCIPALS['reader-a-001'];
  const outsider = TEST_PRINCIPALS['outsider-a'];

  it('lets a franchisor publish and read any store in scope', () => {
    expect(canPublishToStore(franchisor, 'store-001')).toBe(true);
    expect(canReadStore(franchisor, 'store-999')).toBe(true);
  });

  it('never lets a store reader publish, but lets it read assigned stores only', () => {
    expect(canPublishToStore(reader, 'store-001')).toBe(false);
    expect(canReadStore(reader, 'store-001')).toBe(true);
    expect(canReadStore(reader, 'store-002')).toBe(false);
  });

  it('denies an unauthorized member everything', () => {
    expect(canPublishToStore(outsider, 'store-001')).toBe(false);
    expect(canReadStore(outsider, 'store-001')).toBe(false);
  });
});
