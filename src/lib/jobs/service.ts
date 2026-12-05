import { loadBoard, loadJob } from "../ats/boards";
import { LIST_TTL_MS, TtlCache } from "../ats/cache";
import { parseCompany } from "../ats/company";
import {
  BoardNotFoundError,
  CompanyRequiredError,
  InputError,
} from "../ats/errors";
import { type Ats, type Board, type JobDetail, type JobSummary, ATS_VALUES, assertNever } from "../ats/types";

const resolvedBoards = new TtlCache<{ ats: Ats; slug: string }>(200);

const JOB_ID = /^[A-Za-z0-9_-]{1,80}$/;

export type SearchInput = {
  company?: string;
  keyword?: string;
  location?: string;
  remote?: boolean;
};

export type SearchResult = {
  ats: Ats;
  slug: string;
  company: string;
  total: number;
  alsoFoundOn: Ats[];
  jobs: JobSummary[];
};

export type ListResult = {
  ats: Ats;
  slug: string;
  company: string;
  total: number;
  alsoFoundOn: Ats[];
  jobs: JobSummary[];
};

type Resolved = {
  ats: Ats;
  slug: string;
  board: Board;
  alsoFoundOn: Ats[];
};

function sortJobs(jobs: JobSummary[]): JobSummary[] {
  return [...jobs].sort((a, b) => {
    const aTime = Date.parse(a.updatedAt ?? a.postedAt ?? "") || 0;
    const bTime = Date.parse(b.updatedAt ?? b.postedAt ?? "") || 0;
    if (aTime !== bTime) return bTime - aTime;
    return a.title.localeCompare(b.title);
  });
}

function matches(job: JobSummary, input: SearchInput): boolean {
  if (input.remote !== undefined && job.remote !== input.remote) return false;
  const location = input.location?.trim().toLowerCase();
  if (location && !job.location.toLowerCase().includes(location)) return false;
  const keyword = input.keyword?.trim().toLowerCase();
  if (keyword) {
    const haystack = [job.title, job.department, job.team, job.location]
      .filter((part): part is string => Boolean(part))
      .join(" ")
      .toLowerCase();
    const words = keyword.split(/\s+/).filter(Boolean);
    if (!words.every((word) => haystack.includes(word))) return false;
  }
  return true;
}

async function loadFirst(ats: Ats, slugs: string[]): Promise<Board> {
  let last: BoardNotFoundError | null = null;
  for (const slug of slugs) {
    try {
      return await loadBoard(ats, slug);
    } catch (error) {
      if (error instanceof BoardNotFoundError) {
        last = error;
        continue;
      }
      throw error;
    }
  }
  throw last ?? new BoardNotFoundError(slugs[0] ?? "", ats);
}

function resolutionKey(slugs: string[]): string {
  return slugs.join("|");
}

async function resolveBoard(company: string, ats: Ats | undefined): Promise<Resolved> {
  const query = parseCompany(company, ats);
  if (!query.ats) {
    const cached = resolvedBoards.get(resolutionKey(query.slugs));
    if (cached) {
      try {
        const board = await loadBoard(cached.ats, cached.slug);
        return { ats: cached.ats, slug: board.slug, board, alsoFoundOn: [] };
      } catch (error) {
        if (!(error instanceof BoardNotFoundError)) throw error;
        resolvedBoards.delete(resolutionKey(query.slugs));
      }
    }
  }
  if (query.ats) {
    const board = await loadFirst(query.ats, query.slugs);
    return { ats: query.ats, slug: board.slug, board, alsoFoundOn: [] };
  }

  const attempts = await Promise.all(
    ATS_VALUES.map(async (provider) => {
      try {
        const board = await loadFirst(provider, query.slugs);
        return { ok: true as const, board };
      } catch (error) {
        return { ok: false as const, error, provider };
      }
    }),
  );

  const hits = attempts.filter((attempt) => attempt.ok);
  if (hits.length === 0) {
    const allMissing = attempts.every(
      (attempt) => !attempt.ok && attempt.error instanceof BoardNotFoundError,
    );
    if (allMissing) throw new BoardNotFoundError(query.slugs[0] ?? company, "any");
    const upstream = attempts.find((attempt) => !attempt.ok && !(attempt.error instanceof BoardNotFoundError));
    if (upstream && !upstream.ok) throw upstream.error;
    throw new BoardNotFoundError(query.slugs[0] ?? company, "any");
  }

  hits.sort((a, b) => b.board.jobs.length - a.board.jobs.length);
  const best = hits[0].board;
  const alsoFoundOn = hits.slice(1).map((hit) => hit.board.ats);
  resolvedBoards.set(resolutionKey(query.slugs), { ats: best.ats, slug: best.slug }, LIST_TTL_MS);
  return { ats: best.ats, slug: best.slug, board: best, alsoFoundOn };
}

export function resetResolvedBoards(): void {
  resolvedBoards.clear();
}

export async function searchJobs(input: SearchInput): Promise<SearchResult> {
  const company = input.company?.trim();
  if (!company) throw new CompanyRequiredError();
  const resolved = await resolveBoard(company, undefined);
  const jobs = sortJobs(resolved.board.jobs.filter((job) => matches(job, input)));
  return {
    ats: resolved.ats,
    slug: resolved.slug,
    company: resolved.board.company,
    total: jobs.length,
    alsoFoundOn: resolved.alsoFoundOn,
    jobs,
  };
}

export async function listCompanyJobs(company: string, ats?: Ats): Promise<ListResult> {
  const resolved = await resolveBoard(company, ats);
  const jobs = sortJobs(resolved.board.jobs);
  return {
    ats: resolved.ats,
    slug: resolved.slug,
    company: resolved.board.company,
    total: jobs.length,
    alsoFoundOn: resolved.alsoFoundOn,
    jobs,
  };
}

export async function getJob(ats: Ats, company: string, jobId: string): Promise<JobDetail> {
  if (!JOB_ID.test(jobId)) {
    throw new InputError(
      "job_id must be the id from search_jobs or list_company_jobs (letters, numbers, hyphens, or underscores).",
    );
  }
  const query = parseCompany(company, ats);
  let lastMissing: BoardNotFoundError | null = null;
  for (const slug of query.slugs) {
    try {
      return await loadJob(query.ats ?? ats, slug, jobId);
    } catch (error) {
      if (error instanceof BoardNotFoundError) {
        lastMissing = error;
        continue;
      }
      throw error;
    }
  }
  throw lastMissing ?? new BoardNotFoundError(query.slugs[0] ?? company, ats);
}

export function atsLabel(ats: Ats): string {
  switch (ats) {
    case "greenhouse":
      return "Greenhouse";
    case "lever":
      return "Lever";
    case "ashby":
      return "Ashby";
    case "workable":
      return "Workable";
    default:
      return assertNever(ats);
  }
}
