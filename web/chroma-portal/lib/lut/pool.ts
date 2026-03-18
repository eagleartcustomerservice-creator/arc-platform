/**
 * Async pool runner — executes tasks with a concurrency cap.
 *
 * @param tasks   Array of thunks that return promises
 * @param concurrency  Max parallel tasks (default 2)
 * @param onProgress   Called after each task completes with (done, total)
 * @returns PromiseSettledResult for each task (in order)
 */
export async function runPool<T>(
  tasks: Array<() => Promise<T>>,
  concurrency: number,
  onProgress?: (done: number, total: number) => void,
): Promise<Array<PromiseSettledResult<T>>> {
  const total = tasks.length;
  if (total === 0) return [];

  let done = 0;
  let idx = 0;
  const results: Array<PromiseSettledResult<T>> = new Array(total);

  async function worker(): Promise<void> {
    while (idx < total) {
      const i = idx++;
      try {
        const v = await tasks[i]();
        results[i] = { status: 'fulfilled', value: v };
      } catch (e: unknown) {
        results[i] = { status: 'rejected', reason: e };
      }
      done++;
      onProgress?.(done, total);
    }
  }

  const n = Math.max(1, Math.min(concurrency, total));
  await Promise.all(Array.from({ length: n }, worker));
  return results;
}
