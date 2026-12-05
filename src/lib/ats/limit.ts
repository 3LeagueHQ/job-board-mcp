import { RateLimitError } from "./errors";

const PER_HOST_RATE = 2;
const PER_HOST_BURST = 2;
const MAX_WAIT_MS = 5_000;
const GLOBAL_CONCURRENCY = 4;
const HOST_CONCURRENCY = 2;

type Bucket = { tokens: number; updatedAt: number };

const buckets = new Map<string, Bucket>();
const hostQueues = new Map<string, Promise<void>>();

class Semaphore {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly max: number) {}

  async acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waiting.push(resolve);
    });
  }

  release(): void {
    const next = this.waiting.shift();
    if (next) {
      next();
      return;
    }
    this.active = Math.max(0, this.active - 1);
  }
}

const globalSlots = new Semaphore(GLOBAL_CONCURRENCY);
const hostSlots = new Map<string, Semaphore>();

function slotsFor(host: string): Semaphore {
  const existing = hostSlots.get(host);
  if (existing) return existing;
  const created = new Semaphore(HOST_CONCURRENCY);
  hostSlots.set(host, created);
  return created;
}

function takeOrWait(host: string): number {
  const now = Date.now();
  const bucket = buckets.get(host) ?? { tokens: PER_HOST_BURST, updatedAt: now };
  const elapsedSeconds = Math.max(0, now - bucket.updatedAt) / 1000;
  const tokens = Math.min(PER_HOST_BURST, bucket.tokens + elapsedSeconds * PER_HOST_RATE);
  if (tokens >= 1) {
    buckets.set(host, { tokens: tokens - 1, updatedAt: now });
    return 0;
  }
  buckets.set(host, { tokens, updatedAt: now });
  return Math.ceil(((1 - tokens) / PER_HOST_RATE) * 1000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function pace(host: string): Promise<void> {
  const previous = hostQueues.get(host) ?? Promise.resolve();
  let releaseQueue: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });
  const run = previous
    .catch(() => undefined)
    .then(async () => {
      let waited = 0;
      for (;;) {
        const wait = takeOrWait(host);
        if (wait === 0) return;
        waited += wait;
        if (waited > MAX_WAIT_MS) throw new RateLimitError(host);
        await sleep(wait);
      }
    })
    .finally(() => {
      releaseQueue();
      if (hostQueues.get(host) === current) hostQueues.delete(host);
    });
  hostQueues.set(host, current);
  await run;
}

export async function withOutboundLimit<T>(host: string, task: () => Promise<T>): Promise<T> {
  await globalSlots.acquire();
  try {
    const hostLimit = slotsFor(host);
    await hostLimit.acquire();
    try {
      await pace(host);
      return await task();
    } finally {
      hostLimit.release();
    }
  } finally {
    globalSlots.release();
  }
}

export function resetLimiter(): void {
  buckets.clear();
  hostQueues.clear();
  hostSlots.clear();
}

export const limiterInternals = { takeOrWait };
