import crypto from 'node:crypto';

export async function sha256OfStream(
  chunks: AsyncIterable<Uint8Array>,
): Promise<{ sha256: string; bytes: number }> {
  const hash = crypto.createHash('sha256');
  let bytes = 0;

  for await (const chunk of chunks) {
    hash.update(Buffer.from(chunk));
    bytes += chunk.byteLength;
  }

  return { sha256: hash.digest('hex'), bytes };
}

class AsyncFanoutQueue<T> {
  private items: T[] = [];
  private done = false;
  private error: unknown = null;
  private waiters: Array<{
    resolve: (value: IteratorResult<T>) => void;
    reject: (reason?: unknown) => void;
  }> = [];

  push(item: T): void {
    if (this.done || this.error) return;
    this.items.push(item);
    this.flush();
  }

  close(): void {
    if (this.done || this.error) return;
    this.done = true;
    this.flush();
  }

  fail(error: unknown): void {
    if (this.done || this.error) return;
    this.error = error ?? new Error('unknown stream fanout error');
    this.flush();
  }

  async next(): Promise<IteratorResult<T>> {
    if (this.items.length > 0) {
      return { value: this.items.shift() as T, done: false };
    }

    if (this.error) {
      throw this.error;
    }

    if (this.done) {
      return { value: undefined as T, done: true };
    }

    return new Promise<IteratorResult<T>>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  private flush(): void {
    while (this.waiters.length > 0) {
      if (this.items.length > 0) {
        const waiter = this.waiters.shift();
        waiter?.resolve({ value: this.items.shift() as T, done: false });
        continue;
      }

      if (this.error) {
        const waiter = this.waiters.shift();
        waiter?.reject(this.error);
        continue;
      }

      if (this.done) {
        const waiter = this.waiters.shift();
        waiter?.resolve({ value: undefined as T, done: true });
        continue;
      }

      break;
    }
  }
}

/**
 * Tee one async stream into two async iterables.
 * Useful for upload + hashing without decoding the bytes twice.
 */
export function tee(chunks: AsyncIterable<Uint8Array>) {
  const left = new AsyncFanoutQueue<Uint8Array>();
  const right = new AsyncFanoutQueue<Uint8Array>();

  void (async () => {
    try {
      for await (const chunk of chunks) {
        left.push(chunk);
        right.push(chunk);
      }
      left.close();
      right.close();
    } catch (error) {
      left.fail(error);
      right.fail(error);
    }
  })();

  function asIterable(queue: AsyncFanoutQueue<Uint8Array>): AsyncIterable<Uint8Array> {
    return {
      [Symbol.asyncIterator]() {
        return {
          next: () => queue.next(),
        };
      },
    };
  }

  return [asIterable(left), asIterable(right)] as const;
}
