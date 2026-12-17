/** In-process serialisation per key. DB constraints remain the multi-instance backstop. */
export class KeyedLock {
  private readonly tails = new Map<string, Promise<void>>();

  run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => (release = resolve));
    const tail = previous.then(() => current);
    this.tails.set(key, tail);

    return previous.then(work).finally(() => {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    });
  }
}
