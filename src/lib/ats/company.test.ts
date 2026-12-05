import { describe, expect, it } from "vitest";

import { parseCompany } from "./company";
import { InputError } from "./errors";

describe("parseCompany", () => {
  it("accepts a slug and tries the lowercase form first", () => {
    expect(parseCompany("Airbnb")).toEqual({ slugs: ["airbnb", "Airbnb"] });
  });

  it("turns a display name into a slug", () => {
    expect(parseCompany("New York Times")).toEqual({ slugs: ["new-york-times"] });
  });

  it("reads the ATS and slug from a careers URL", () => {
    expect(parseCompany("https://jobs.lever.co/spotify/")).toEqual({
      slugs: ["spotify"],
      ats: "lever",
    });
    expect(parseCompany("https://jobs.ashbyhq.com/ramp")).toEqual({
      slugs: ["ramp"],
      ats: "ashby",
    });
    expect(parseCompany("https://apply.workable.com/epignosis/j/ABC123")).toEqual({
      slugs: ["epignosis"],
      ats: "workable",
    });
  });

  it("rejects aggregator and custom-domain URLs", () => {
    expect(() => parseCompany("https://www.linkedin.com/jobs")).toThrow(InputError);
    expect(() => parseCompany("https://careers.airbnb.com/positions")).toThrow(
      /Custom career domains/,
    );
  });

  it("rejects a Workable short link that has no company slug", () => {
    expect(() => parseCompany("https://apply.workable.com/j/ABC123")).toThrow(
      /without the company slug/,
    );
  });

  it("rejects an ats that disagrees with the URL", () => {
    expect(() => parseCompany("https://boards.greenhouse.io/airbnb", "lever")).toThrow(
      /does not match ats/,
    );
  });
});
