import { type Ats, assertNever } from "./types";

export class InputError extends Error {
  readonly code = "invalid_input" as const;

  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

export class BoardNotFoundError extends Error {
  readonly code = "board_not_found" as const;

  constructor(
    readonly slug: string,
    readonly ats: Ats | "any",
  ) {
    super(boardNotFoundMessage(slug, ats));
    this.name = "BoardNotFoundError";
  }
}

export class JobNotFoundError extends Error {
  readonly code = "job_not_found" as const;

  constructor(
    readonly slug: string,
    readonly ats: Ats,
    readonly jobId: string,
  ) {
    super(
      `No open role with id "${jobId}" was found on the ${ats} board "${slug}". Use the jobId returned by search_jobs or list_company_jobs. The role may have closed.`,
    );
    this.name = "JobNotFoundError";
  }
}

export class CompanyRequiredError extends Error {
  readonly code = "company_required" as const;

  constructor() {
    super(
      "search_jobs reads one employer's public job board. Pass company as a board slug (for example airbnb, spotify, or ramp) or a careers URL such as https://boards.greenhouse.io/airbnb. This server does not search LinkedIn, Indeed, or other aggregators.",
    );
    this.name = "CompanyRequiredError";
  }
}

export class UpstreamError extends Error {
  readonly code = "upstream" as const;

  constructor(message: string) {
    super(message);
    this.name = "UpstreamError";
  }
}

export class RateLimitError extends Error {
  readonly code = "rate_limit" as const;

  constructor(host: string) {
    super(
      `Too many reads of ${host} at once. Wait a few seconds and try that board again.`,
    );
    this.name = "RateLimitError";
  }
}

function boardNotFoundMessage(slug: string, ats: Ats | "any"): string {
  if (ats === "any") {
    return `No public Greenhouse, Lever, Ashby, or Workable board was found for "${slug}". Use the slug from the employer's own careers URL, such as airbnb (boards.greenhouse.io), spotify (jobs.lever.co), ramp (jobs.ashbyhq.com), or epignosis (apply.workable.com). Pass ats when you already know which system they use.`;
  }
  const pattern = careerPattern(ats);
  return `No public ${ats} board was found for "${slug}". The slug is the path segment in ${pattern}.`;
}

function careerPattern(ats: Ats): string {
  switch (ats) {
    case "greenhouse":
      return "boards.greenhouse.io/{slug}";
    case "lever":
      return "jobs.lever.co/{slug}";
    case "ashby":
      return "jobs.ashbyhq.com/{slug}";
    case "workable":
      return "apply.workable.com/{slug}";
    default:
      return assertNever(ats);
  }
}

export function friendlyToolError(error: unknown): string {
  if (
    error instanceof InputError ||
    error instanceof BoardNotFoundError ||
    error instanceof JobNotFoundError ||
    error instanceof CompanyRequiredError ||
    error instanceof UpstreamError ||
    error instanceof RateLimitError
  ) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return "The job board could not be read. Try again in a moment.";
  }
  return "The job board could not be read. Try again in a moment.";
}
