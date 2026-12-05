import { capText, htmlToText } from "./html";
import { type Ats, type JobDetail, type JobSummary } from "./types";

export type ParsedBoard = {
  company: string;
  jobs: JobSummary[];
  details: Map<string, JobDetail>;
};

function record(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function stringList(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((item) => text(item))
    .filter((item): item is string => item !== null);
}

function namedList(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const names = value
    .map((item) => text(record(item)?.name))
    .filter((item): item is string => item !== null);
  return names.length > 0 ? names.join(", ") : null;
}

function joinLocations(parts: Array<string | null>): string {
  const unique: string[] = [];
  for (const part of parts) {
    const cleaned = part?.trim();
    if (!cleaned) continue;
    if (unique.some((item) => item.toLowerCase() === cleaned.toLowerCase())) continue;
    unique.push(cleaned);
  }
  if (unique.length === 0) return "Location not listed";
  const shown = unique.slice(0, 8);
  const extra = unique.length - shown.length;
  return extra > 0 ? `${shown.join("; ")}; +${extra} more` : shown.join("; ");
}

function isoFromEpochMs(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function money(amount: number, currency: string | null): string {
  const formatted = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
  return currency ? `${formatted} ${currency}` : formatted;
}

const EMPLOYMENT_LABELS: Record<string, string> = {
  FullTime: "Full-time",
  PartTime: "Part-time",
  Intern: "Intern",
  Contract: "Contract",
  Temporary: "Temporary",
};

function employmentLabel(value: string | null): string | null {
  if (!value) return null;
  return EMPLOYMENT_LABELS[value] ?? value;
}

function locationLooksRemote(location: string): boolean {
  return /\bremote\b/i.test(location) && !/\bhybrid\b/i.test(location);
}

function greenhouseRemote(meta: unknown, location: string): boolean {
  if (Array.isArray(meta)) {
    for (const item of meta) {
      const row = record(item);
      const name = text(row?.name);
      const value = text(row?.value);
      if (!name || !value || !/workplace type/i.test(name)) continue;
      if (/hybrid/i.test(value)) return false;
      if (/remote/i.test(value)) return true;
      return false;
    }
  }
  return locationLooksRemote(location);
}

function formatGreenhousePay(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const parts: string[] = [];
  for (const item of value) {
    const row = record(item);
    if (!row) continue;
    const currency = text(row.currency_type);
    const min = typeof row.min_cents === "number" ? row.min_cents / 100 : null;
    const max = typeof row.max_cents === "number" ? row.max_cents / 100 : null;
    const title = text(row.title);
    let span = "";
    if (min !== null && max !== null) span = `${money(min, null)}–${money(max, currency)}`;
    else if (min !== null) span = money(min, currency);
    else if (max !== null) span = money(max, currency);
    if (!span) continue;
    parts.push(title ? `${span} (${title})` : span);
  }
  return parts.length > 0 ? parts.join("; ") : null;
}

function formatLeverPay(posting: Record<string, unknown>): string | null {
  const described = text(posting.salaryDescriptionPlain);
  if (described) return described;
  const range = record(posting.salaryRange);
  if (range) {
    const currency = text(range.currency);
    const min = typeof range.min === "number" ? range.min : null;
    const max = typeof range.max === "number" ? range.max : null;
    const interval = text(range.interval);
    let span = "";
    if (min !== null && max !== null) span = `${money(min, null)}–${money(max, currency)}`;
    else if (min !== null) span = money(min, currency);
    else if (max !== null) span = money(max, currency);
    if (span) return interval ? `${span} (${interval})` : span;
  }
  const additional = text(posting.additionalPlain);
  if (additional && additional.length <= 600 && /\$\s?\d/.test(additional)) return additional;
  return null;
}

function leverDescription(posting: Record<string, unknown>): string {
  const parts: string[] = [];
  const plain = text(posting.descriptionPlain);
  if (plain) parts.push(plain);
  else {
    const html = text(posting.description);
    if (html) parts.push(htmlToText(html));
  }
  if (Array.isArray(posting.lists)) {
    for (const item of posting.lists) {
      const list = record(item);
      if (!list) continue;
      const heading = text(list.text);
      const body = text(list.content);
      if (heading) parts.push(heading);
      if (body) parts.push(htmlToText(body));
    }
  }
  return capText(parts.join("\n\n"));
}

function ashbyCompensation(job: Record<string, unknown>): string | null {
  if (bool(job.shouldDisplayCompensationOnJobPostings) === false) return null;
  const compensation = record(job.compensation);
  return (
    text(compensation?.compensationTierSummary) ??
    text(compensation?.scrapeableCompensationSalarySummary)
  );
}

function ashbyRemote(job: Record<string, unknown>, location: string): boolean {
  const workplace = text(job.workplaceType);
  if (workplace) {
    if (/hybrid/i.test(workplace)) return false;
    if (/^remote$/i.test(workplace)) return true;
    return false;
  }
  if (bool(job.isRemote) === true) return true;
  return locationLooksRemote(location);
}

function leverRemote(workplace: string | null, location: string): boolean {
  if (workplace) {
    if (/hybrid/i.test(workplace)) return false;
    if (/remote/i.test(workplace)) return true;
    return false;
  }
  return locationLooksRemote(location);
}

function baseSummary(
  ats: Ats,
  slug: string,
  company: string,
  fields: Omit<JobSummary, "ats" | "slug" | "company">,
): JobSummary {
  return { ats, slug, company, ...fields };
}

export function parseGreenhouseBoard(payload: unknown, slug: string): ParsedBoard | null {
  const body = record(payload);
  if (!body || !Array.isArray(body.jobs)) return null;
  const company =
    text(record(body.jobs[0])?.company_name) ??
    slug;
  const jobs: JobSummary[] = [];
  for (const item of body.jobs) {
    const job = record(item);
    if (!job || (typeof job.id !== "number" && typeof job.id !== "string")) continue;
    const location = joinLocations([text(record(job.location)?.name)]);
    const applyUrl = text(job.absolute_url) ?? "";
    jobs.push(
      baseSummary("greenhouse", slug, text(job.company_name) ?? company, {
        title: text(job.title) ?? "Untitled role",
        location,
        remote: greenhouseRemote(job.metadata, location),
        jobId: String(job.id),
        postedAt: text(job.first_published),
        updatedAt: text(job.updated_at),
        applyUrl,
        url: applyUrl,
        department: null,
        team: null,
        employmentType: null,
      }),
    );
  }
  return { company, jobs, details: new Map() };
}

export function parseGreenhouseJob(
  payload: unknown,
  slug: string,
  fallbackCompany: string,
): JobDetail | null {
  const job = record(payload);
  if (!job || (typeof job.id !== "number" && typeof job.id !== "string")) return null;
  const location = joinLocations([text(record(job.location)?.name)]);
  const applyUrl = text(job.absolute_url) ?? "";
  const company = text(job.company_name) ?? fallbackCompany;
  const content = text(job.content);
  return {
    ...baseSummary("greenhouse", slug, company, {
      title: text(job.title) ?? "Untitled role",
      location,
      remote: greenhouseRemote(job.metadata, location),
      jobId: String(job.id),
      postedAt: text(job.first_published),
      updatedAt: text(job.updated_at),
      applyUrl,
      url: applyUrl,
      department: namedList(job.departments),
      team: null,
      employmentType: null,
    }),
    description: capText(content ? htmlToText(content) : ""),
    compensation: formatGreenhousePay(job.pay_input_ranges),
  };
}

export function parseLeverBoard(payload: unknown, slug: string): ParsedBoard | null {
  if (!Array.isArray(payload)) return null;
  const company = slug;
  const jobs: JobSummary[] = [];
  const details = new Map<string, JobDetail>();
  for (const item of payload) {
    const posting = record(item);
    const id = text(posting?.id);
    if (!posting || !id) continue;
    const categories = record(posting.categories);
    const location = joinLocations([
      text(categories?.location),
      ...stringList(categories?.allLocations),
    ]);
    const summary = baseSummary("lever", slug, company, {
      title: text(posting.text) ?? "Untitled role",
      location,
      remote: leverRemote(text(posting.workplaceType), location),
      jobId: id,
      postedAt: isoFromEpochMs(posting.createdAt),
      updatedAt: null,
      applyUrl: text(posting.applyUrl) ?? text(posting.hostedUrl) ?? "",
      url: text(posting.hostedUrl) ?? text(posting.applyUrl) ?? "",
      department: text(categories?.department),
      team: text(categories?.team),
      employmentType: text(categories?.commitment),
    });
    jobs.push(summary);
    details.set(id, {
      ...summary,
      description: leverDescription(posting),
      compensation: formatLeverPay(posting),
    });
  }
  return { company, jobs, details };
}

export function parseLeverJob(payload: unknown, slug: string): JobDetail | null {
  const parsed = parseLeverBoard([payload], slug);
  return parsed?.jobs[0] ? parsed.details.get(parsed.jobs[0].jobId) ?? null : null;
}

export function parseAshbyBoard(payload: unknown, slug: string): ParsedBoard | null {
  const body = record(payload);
  if (!body || !Array.isArray(body.jobs)) return null;
  const company = slug;
  const jobs: JobSummary[] = [];
  const details = new Map<string, JobDetail>();
  for (const item of body.jobs) {
    const job = record(item);
    const id = text(job?.id);
    if (!job || !id) continue;
    if (bool(job.isListed) === false) continue;
    const secondary = Array.isArray(job.secondaryLocations)
      ? job.secondaryLocations.map((entry) => text(record(entry)?.location))
      : [];
    const location = joinLocations([text(job.location), ...secondary]);
    const summary = baseSummary("ashby", slug, company, {
      title: text(job.title) ?? "Untitled role",
      location,
      remote: ashbyRemote(job, location),
      jobId: id,
      postedAt: text(job.publishedAt),
      updatedAt: text(job.publishedAt),
      applyUrl: text(job.applyUrl) ?? text(job.jobUrl) ?? "",
      url: text(job.jobUrl) ?? text(job.applyUrl) ?? "",
      department: text(job.department),
      team: text(job.team),
      employmentType: employmentLabel(text(job.employmentType)),
    });
    jobs.push(summary);
    const plain = text(job.descriptionPlain);
    const html = text(job.descriptionHtml);
    details.set(id, {
      ...summary,
      description: capText(plain ?? (html ? htmlToText(html) : "")),
      compensation: ashbyCompensation(job),
    });
  }
  return { company, jobs, details };
}

function placeLine(parts: Array<string | null>): string | null {
  const bits = parts.map((part) => part?.trim() ?? "").filter((part) => part.length > 0);
  return bits.length > 0 ? bits.join(", ") : null;
}

function workableLocation(job: Record<string, unknown>): string {
  const extras = Array.isArray(job.locations)
    ? job.locations.map((entry) => {
        const place = record(entry);
        return placeLine([
          text(place?.city),
          text(place?.region) ?? text(place?.state),
          text(place?.country),
        ]);
      })
    : [];
  return joinLocations([
    placeLine([text(job.city), text(job.state), text(job.country)]),
    ...extras,
  ]);
}

export function parseWorkableBoard(payload: unknown, slug: string): ParsedBoard | null {
  const body = record(payload);
  if (!body || !Array.isArray(body.jobs)) return null;
  const company = text(body.name) ?? slug;
  const jobs: JobSummary[] = [];
  const details = new Map<string, JobDetail>();
  for (const item of body.jobs) {
    const job = record(item);
    const id = text(job?.shortcode);
    if (!job || !id) continue;
    const location = workableLocation(job);
    const summary = baseSummary("workable", slug, company, {
      title: text(job.title) ?? "Untitled role",
      location,
      remote: bool(job.telecommuting) === true,
      jobId: id,
      postedAt: text(job.created_at),
      updatedAt: text(job.published_on),
      applyUrl: text(job.application_url) ?? text(job.url) ?? text(job.shortlink) ?? "",
      url: text(job.url) ?? text(job.shortlink) ?? text(job.application_url) ?? "",
      department: text(job.department),
      team: null,
      employmentType: text(job.employment_type),
    });
    jobs.push(summary);
    const description = text(job.description);
    if (description) {
      details.set(id, {
        ...summary,
        description: capText(htmlToText(description)),
        compensation: null,
      });
    }
  }
  return { company, jobs, details };
}
