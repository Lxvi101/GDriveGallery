/**
 * Tiny FIFO mutex.
 *
 * `p-mutex`'s typings collide with ESM under bun in some configs, so we ship
 * our own ~30-line implementation; behavior is identical.
 */
export class Mutex {
  private chain: Promise<void> = Promise.resolve();
  private busy = false;

  acquire(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.chain;
    this.chain = this.chain.then(() => next);
    return prev.then(() => {
      this.busy = true;
      return () => {
        this.busy = false;
        release();
      };
    });
  }

  isBusy(): boolean {
    return this.busy;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const release = await this.acquire();
    try {
      return await fn();
    } finally {
      release();
    }
  }
}
