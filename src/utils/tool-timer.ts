/**
 * Records the wall-clock window during which tool handlers ran, so the benchmark
 * can report tool time separately from model latency.
 */
export const toolTimer = {
  start: 0,
  end: 0,
  calls: 0,
  reset() {
    this.start = 0;
    this.end = 0;
    this.calls = 0;
  },
  get elapsedMs() {
    return this.end - this.start;
  },
};

/** Runs a tool handler body and records it in `toolTimer`. */
export async function timed<T>(run: () => T | Promise<T>): Promise<T> {
  const startedAt = performance.now();
  if (toolTimer.start === 0) toolTimer.start = startedAt;
  toolTimer.calls += 1;
  const result = await run();
  toolTimer.end = Math.max(toolTimer.end, performance.now());
  return result;
}
