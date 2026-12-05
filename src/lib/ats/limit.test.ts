import { afterEach, describe, expect, it } from "vitest";

import { limiterInternals, resetLimiter } from "./limit";

describe("per-host token bucket", () => {
  afterEach(() => {
    resetLimiter();
  });

  it("allows a burst of two and then waits", () => {
    const host = "boards-api.greenhouse.io";
    expect(limiterInternals.takeOrWait(host)).toBe(0);
    expect(limiterInternals.takeOrWait(host)).toBe(0);
    expect(limiterInternals.takeOrWait(host)).toBeGreaterThan(0);
  });
});
