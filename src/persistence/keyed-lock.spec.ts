import { KeyedLock } from './keyed-lock';

describe('KeyedLock', () => {
  it('runs work for the same key one at a time, in arrival order', async () => {
    const lock = new KeyedLock();
    const order: string[] = [];
    const task = (name: string, ms: number) =>
      lock.run('k', async () => {
        order.push(`start ${name}`);
        await new Promise((resolve) => setTimeout(resolve, ms));
        order.push(`end ${name}`);
      });

    await Promise.all([task('a', 20), task('b', 0), task('c', 5)]);
    expect(order).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('does not block work on different keys', async () => {
    const lock = new KeyedLock();
    let releaseFirst!: () => void;
    const first = lock.run('one', () => new Promise<void>((resolve) => (releaseFirst = resolve)));
    const second = lock.run('two', async () => 'done');
    await expect(second).resolves.toBe('done');
    releaseFirst();
    await first;
  });

  it('keeps running after a task fails', async () => {
    const lock = new KeyedLock();
    await expect(lock.run('k', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(lock.run('k', async () => 'ok')).resolves.toBe('ok');
  });
});
