import { DETAIL_TTL_MS, LIST_TTL_MS, NEGATIVE_TTL_MS, TtlCache } from "./cache";
import { BoardNotFoundError, JobNotFoundError, UpstreamError } from "./errors";
import { getJson, HttpNotFoundError } from "./http";
import {
  parseAshbyBoard,
  parseGreenhouseBoard,
  parseGreenhouseJob,
  parseLeverBoard,
  parseLeverJob,
  parseWorkableBoard,
} from "./parse";
import { type Ats, type Board, type JobDetail, assertNever } from "./types";

const listCache = new TtlCache<Board>(100);
const detailCache = new TtlCache<JobDetail>(300);
const detailPacks = new TtlCache<Map<string, JobDetail>>(40);
const negativeCache = new TtlCache<true>(200);
const inflight = new Map<string, Promise<Board>>();

function listKey(ats: Ats, slug: string): string {
  return `list:${ats}:${slug}`;
}

function packKey(ats: Ats, slug: string): string {
  return `pack:${ats}:${slug}`;
}

function negativeKey(ats: Ats, slug: string): string {
  return `neg:${ats}:${slug}`;
}

function jobKey(ats: Ats, slug: string, jobId: string): string {
  return `job:${ats}:${slug}:${jobId}`;
}

function boardUrl(ats: Ats, slug: string, jobId?: string): string {
  const safeSlug = encodeURIComponent(slug);
  switch (ats) {
    case "greenhouse":
      if (jobId) {
        return `https://boards-api.greenhouse.io/v1/boards/${safeSlug}/jobs/${encodeURIComponent(jobId)}?pay_transparency=true`;
      }
      return `https://boards-api.greenhouse.io/v1/boards/${safeSlug}/jobs`;
    case "lever":
      if (jobId) return `https://api.lever.co/v0/postings/${safeSlug}/${encodeURIComponent(jobId)}`;
      return `https://api.lever.co/v0/postings/${safeSlug}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${safeSlug}?includeCompensation=true`;
    case "workable":
      if (jobId) {
        return `https://apply.workable.com/api/v1/widget/accounts/${safeSlug}?details=true`;
      }
      return `https://apply.workable.com/api/v1/widget/accounts/${safeSlug}`;
    default:
      return assertNever(ats);
  }
}

function remember(
  ats: Ats,
  slug: string,
  company: string,
  jobs: Board["jobs"],
  details: Map<string, JobDetail>,
): Board {
  const board: Board = { ats, slug, company, jobs };
  listCache.set(listKey(ats, slug), board, LIST_TTL_MS);
  if (details.size > 0) detailPacks.set(packKey(ats, slug), details, DETAIL_TTL_MS);
  return board;
}

async function fetchBoard(ats: Ats, slug: string, detailed: boolean): Promise<Board> {
  if (negativeCache.get(negativeKey(ats, slug))) {
    throw new BoardNotFoundError(slug, ats);
  }
  const cached = listCache.get(listKey(ats, slug));
  const packed = detailPacks.get(packKey(ats, slug));
  if (cached && (!detailed || packed || ats === "greenhouse" || ats === "lever")) {
    return cached;
  }
  const key = `${detailed ? "detail-board" : "list"}:${ats}:${slug}`;
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    let payload: unknown;
    try {
      payload = await getJson(boardUrl(ats, slug, detailed ? "details" : undefined));
    } catch (error) {
      if (error instanceof HttpNotFoundError) {
        negativeCache.set(negativeKey(ats, slug), true, NEGATIVE_TTL_MS);
        throw new BoardNotFoundError(slug, ats);
      }
      throw error;
    }
    const parsed = parsePayload(ats, payload, slug);
    if (!parsed) {
      throw new UpstreamError(`The ${ats} board for "${slug}" returned an unexpected JSON shape.`);
    }
    return remember(ats, slug, parsed.company, parsed.jobs, parsed.details);
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, task);
  return task;
}

function parsePayload(ats: Ats, payload: unknown, slug: string) {
  switch (ats) {
    case "greenhouse":
      return parseGreenhouseBoard(payload, slug);
    case "lever":
      return parseLeverBoard(payload, slug);
    case "ashby":
      return parseAshbyBoard(payload, slug);
    case "workable":
      return parseWorkableBoard(payload, slug);
    default:
      return assertNever(ats);
  }
}

export function loadBoard(ats: Ats, slug: string): Promise<Board> {
  return fetchBoard(ats, slug, false);
}

export async function loadJob(ats: Ats, slug: string, jobId: string): Promise<JobDetail> {
  const cached = detailCache.get(jobKey(ats, slug, jobId));
  if (cached) return cached;
  const packed = detailPacks.get(packKey(ats, slug));
  if (packed) {
    const hit = packed.get(jobId);
    if (!hit) throw new JobNotFoundError(slug, ats, jobId);
    return hit;
  }

  if (ats === "ashby" || ats === "workable") {
    await fetchBoard(ats, slug, true);
    const after = detailPacks.get(packKey(ats, slug));
    const hit = after?.get(jobId);
    if (!hit) {
      const board = listCache.get(listKey(ats, slug));
      if (!board) throw new BoardNotFoundError(slug, ats);
      throw new JobNotFoundError(slug, ats, jobId);
    }
    detailCache.set(jobKey(ats, slug, jobId), hit, DETAIL_TTL_MS);
    return hit;
  }

  try {
    const payload = await getJson(boardUrl(ats, slug, jobId));
    const detail =
      ats === "greenhouse"
        ? parseGreenhouseJob(payload, slug, slug)
        : parseLeverJob(payload, slug);
    if (!detail) {
      throw new UpstreamError(`The ${ats} role "${jobId}" returned an unexpected JSON shape.`);
    }
    detailCache.set(jobKey(ats, slug, jobId), detail, DETAIL_TTL_MS);
    return detail;
  } catch (error) {
    if (!(error instanceof HttpNotFoundError)) throw error;
    const exists = await boardExists(ats, slug);
    if (!exists) throw new BoardNotFoundError(slug, ats);
    throw new JobNotFoundError(slug, ats, jobId);
  }
}

async function boardExists(ats: Ats, slug: string): Promise<boolean> {
  if (listCache.get(listKey(ats, slug))) return true;
  if (negativeCache.get(negativeKey(ats, slug))) return false;
  try {
    if (ats === "lever") {
      await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json&limit=1`);
      return true;
    }
    await loadBoard(ats, slug);
    return true;
  } catch (error) {
    if (error instanceof BoardNotFoundError || error instanceof HttpNotFoundError) return false;
    throw error;
  }
}

export function resetBoards(): void {
  listCache.clear();
  detailCache.clear();
  detailPacks.clear();
  negativeCache.clear();
  inflight.clear();
}
