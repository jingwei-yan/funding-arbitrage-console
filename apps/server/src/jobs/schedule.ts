// A slow exchange must not create an unbounded queue of identical jobs.
export function schedule(name: string, intervalMs: number, run: () => Promise<unknown>) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await run();
    } catch (error) {
      console.warn(name + " failed", error instanceof Error ? error.name : "Unknown error");
    } finally {
      running = false;
    }
  }, intervalMs);
  return () => clearInterval(timer);
}
