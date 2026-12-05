import { InputError } from "./errors";
import { type Ats, isAts } from "./types";

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;

const HOST_ATS: Record<string, Ats> = {
  "boards.greenhouse.io": "greenhouse",
  "job-boards.greenhouse.io": "greenhouse",
  "job-boards.eu.greenhouse.io": "greenhouse",
  "jobs.lever.co": "lever",
  "jobs.ashbyhq.com": "ashby",
  "apply.workable.com": "workable",
};

export type CompanyQuery = {
  slugs: string[];
  ats?: Ats;
};

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function slugVariants(slug: string): string[] {
  const lower = slug.toLowerCase();
  return unique([lower, slug]);
}

export function parseCompany(input: string, ats?: Ats): CompanyQuery {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new InputError("company is empty. Pass a board slug or a careers URL.");
  }
  if (/^https?:\/\//i.test(trimmed)) return parseCareerUrl(trimmed, ats);
  if (SLUG.test(trimmed)) return { slugs: slugVariants(trimmed), ats };
  const normalized = trimmed
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 81);
  if (!SLUG.test(normalized)) {
    throw new InputError(
      "Use a board slug such as airbnb, or a careers URL such as https://boards.greenhouse.io/airbnb. Names can include letters, numbers, spaces, and hyphens.",
    );
  }
  return { slugs: [normalized], ats };
}

function parseCareerUrl(input: string, ats: Ats | undefined): CompanyQuery {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new InputError("That careers URL could not be read.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new InputError("Careers URLs must start with https://.");
  }
  if (url.username || url.password) {
    throw new InputError("Careers URLs must not include a username or password.");
  }
  const fromHost = HOST_ATS[url.hostname.toLowerCase()];
  if (!fromHost) {
    throw new InputError(
      "That host is not a public Greenhouse, Lever, Ashby, or Workable board. Paste one of those careers URLs, or pass the board slug. Custom career domains are not fetched.",
    );
  }
  if (ats && ats !== fromHost) {
    throw new InputError(
      `That URL is a ${fromHost} board, which does not match ats "${ats}".`,
    );
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (fromHost === "workable" && parts[0] === "j") {
    throw new InputError(
      "That Workable link is a job short link without the company slug. Use apply.workable.com/{slug}.",
    );
  }
  const slug = parts[0] ?? "";
  if (!SLUG.test(slug)) {
    throw new InputError(
      `Could not find a board slug in that ${fromHost} URL. Use the first path segment, such as https://jobs.lever.co/spotify.`,
    );
  }
  return { slugs: slugVariants(slug), ats: fromHost };
}

export function parseAts(value: string | undefined): Ats | undefined {
  if (value === undefined || value === "") return undefined;
  if (!isAts(value)) {
    throw new InputError(
      'ats must be one of "greenhouse", "lever", "ashby", or "workable".',
    );
  }
  return value;
}
