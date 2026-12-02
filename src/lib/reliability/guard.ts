import type { CapacitySnapshot } from "@/lib/reliability/contracts";

export class ReliabilityOverloadError extends Error {
  constructor(readonly code: string) {
    super("The protected capacity limit has been reached.");
    this.name = "ReliabilityOverloadError";
  }
}

export class ReliabilityDeadlineError extends Error {
  constructor(readonly code: string) {
    super("The operation exceeded its reliability deadline.");
    this.name = "ReliabilityDeadlineError";
  }
}

export class ReliabilityCircuitOpenError extends Error {
  constructor(readonly code: string) {
    super("The dependency circuit is open.");
    this.name = "ReliabilityCircuitOpenError";
  }
}

export function createBulkhead(options: {
  name: string;
  maxConcurrent: number;
  maxQueued: number;
  overloadCode: string;
}) {
  const maxConcurrent = Math.max(1, Math.trunc(options.maxConcurrent));
  const maxQueued = Math.max(0, Math.trunc(options.maxQueued));
  let active = 0;
  const queue: Array<() => void> = [];

  function start<T>(task: () => Promise<T>, resolve: (value: T) => void, reject: (reason: unknown) => void) {
    active += 1;
    void task().then(resolve, reject).finally(() => {
      active -= 1;
      queue.shift()?.();
    });
  }

  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      if (active < maxConcurrent) {
        return new Promise<T>((resolve, reject) => start(task, resolve, reject));
      }
      if (queue.length >= maxQueued) {
        return Promise.reject(new ReliabilityOverloadError(options.overloadCode));
      }
      return new Promise<T>((resolve, reject) => {
        queue.push(() => start(task, resolve, reject));
      });
    },
    snapshot(): CapacitySnapshot {
      return { name: options.name, active, queued: queue.length, maxConcurrent, maxQueued };
    },
  };
}

export async function withDeadline<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  code = "operation_deadline_exceeded",
) {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task(controller.signal),
      new Promise<T>((_resolve, reject) => {
        timeout = setTimeout(() => {
          reject(new ReliabilityDeadlineError(code));
          controller.abort();
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function createCircuitBreaker(options: {
  name: string;
  failureThreshold: number;
  resetAfterMs: number;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  const failureThreshold = Math.max(1, Math.trunc(options.failureThreshold));
  const resetAfterMs = Math.max(1, Math.trunc(options.resetAfterMs));
  let consecutiveFailures = 0;
  let openUntil = 0;
  let halfOpenProbe = false;

  function state() {
    if (!openUntil) return "closed" as const;
    return now() < openUntil ? "open" as const : "half_open" as const;
  }

  return {
    async run<T>(task: () => Promise<T>): Promise<T> {
      const current = state();
      if (current === "open" || (current === "half_open" && halfOpenProbe)) {
        throw new ReliabilityCircuitOpenError(`${options.name}_circuit_open`);
      }
      if (current === "half_open") halfOpenProbe = true;
      try {
        const result = await task();
        consecutiveFailures = 0;
        openUntil = 0;
        halfOpenProbe = false;
        return result;
      } catch (error) {
        consecutiveFailures += 1;
        if (current === "half_open" || consecutiveFailures >= failureThreshold) {
          openUntil = now() + resetAfterMs;
        }
        halfOpenProbe = false;
        throw error;
      }
    },
    snapshot() {
      return {
        name: options.name,
        state: state(),
        consecutiveFailures,
        retryAfterMs: openUntil ? Math.max(0, openUntil - now()) : 0,
      };
    },
  };
}
