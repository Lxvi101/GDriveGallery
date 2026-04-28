/**
 * Per-key request deduplication.
 *
 * If two thumbnail requests for `(fileId, size)` race, we only run the
 * fetch once and resolve both with the same buffer.
 */
export class InflightDeduper<T> {
  private map = new Map<string, Promise<T>>();

  run(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.map.get(key);
    if (existing) return existing;
    const p = factory().finally(() => {
      this.map.delete(key);
    });
    this.map.set(key, p);
    return p;
  }
}
