import { UpstreamError } from "./errors";
import { withOutboundLimit } from "./limit";

export const USER_AGENT =
  "job-board-mcp/1.0 (read-only; public Greenhouse, Lever, Ashby, and Workable boards)";

const TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 8_000_000;

export class HttpNotFoundError extends Error {
  readonly code = "http_not_found" as const;

  constructor(readonly host: string) {
    super(`No public board was found at ${host}.`);
    this.name = "HttpNotFoundError";
  }
}

function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

async function readBody(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new UpstreamError(
      "The job board response was larger than 8 MB, so it was not loaded.",
    );
  }
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new UpstreamError(
        "The job board response was larger than 8 MB, so it was not loaded.",
      );
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function fetchJson(url: string, host: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        "user-agent": USER_AGENT,
      },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new UpstreamError(
        `The ${host} job board took longer than 10 seconds to answer.`,
      );
    }
    throw new UpstreamError(`The ${host} job board could not be reached.`);
  }

  let finalHost = host;
  try {
    finalHost = new URL(response.url).hostname;
  } catch {
    finalHost = host;
  }
  if (finalHost !== host) {
    throw new UpstreamError(
      `The ${host} job board redirected somewhere else, so the response was ignored.`,
    );
  }
  if (response.status === 404) throw new HttpNotFoundError(host);
  if (!response.ok) {
    throw new UpstreamError(
      `The ${host} job board returned HTTP ${response.status}.`,
    );
  }

  const text = await readBody(response);
  const contentType = response.headers.get("content-type") ?? "";
  const trimmed = text.trim();
  const looksJson = trimmed.startsWith("{") || trimmed.startsWith("[");
  if (!contentType.includes("json") && !looksJson) {
    throw new UpstreamError(`The ${host} job board did not return JSON.`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new UpstreamError(`The ${host} job board returned invalid JSON.`);
  }
}

export function getJson(url: string): Promise<unknown> {
  const host = new URL(url).hostname;
  return withOutboundLimit(host, () => fetchJson(url, host));
}
