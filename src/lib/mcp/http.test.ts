import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetForTests } from "../reset";
import { handleMcpRequest } from "./http";

const greenhouseList = {
  jobs: [
    {
      id: 7,
      title: "Platform Engineer",
      absolute_url: "https://boards.greenhouse.io/acme/jobs/7",
      location: { name: "Remote" },
      updated_at: "2026-12-02T00:00:00.000Z",
      first_published: "2026-12-01T00:00:00.000Z",
      company_name: "Acme",
      metadata: [{ name: "Workplace Type", value: "Remote" }],
    },
  ],
};

beforeEach(() => {
  resetForTests();
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/jobs/7")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: 7,
            title: "Platform Engineer",
            absolute_url: "https://boards.greenhouse.io/acme/jobs/7",
            location: { name: "Remote" },
            company_name: "Acme",
            content: "<p>Keep the platform running for every product team.</p>",
            metadata: [{ name: "Workplace Type", value: "Remote" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    }
    if (url.includes("boards-api.greenhouse.io/v1/boards/acme/jobs")) {
      return Promise.resolve(
        new Response(JSON.stringify(greenhouseList), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    }
    return Promise.resolve(new Response("Not Found", { status: 404 }));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function rpc(method: string, params: unknown, id = 1): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await handleMcpRequest(
    new Request("http://127.0.0.1/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        host: "127.0.0.1",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  );
  const raw = await response.text();
  const dataLine = raw
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .at(-1);
  const body = JSON.parse(dataLine ? dataLine.slice(5).trim() : raw) as Record<string, unknown>;
  return { status: response.status, body };
}

describe("Streamable HTTP", () => {
  it("initializes and lists the three read-only tools", async () => {
    const initialized = await rpc("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "job-board-test", version: "1.0.0" },
    });
    expect(initialized.status).toBe(200);
    const payload = JSON.stringify(initialized.body);
    expect(payload).toContain("job-board-mcp");
    expect(payload).toContain("Direct Apply");

    const listed = await rpc("tools/list", {});
    const result = listed.body.result as { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> };
    expect(result.tools.map((tool) => tool.name).sort()).toEqual([
      "get_job",
      "list_company_jobs",
      "search_jobs",
    ]);
    expect(result.tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
  });

  it("calls search_jobs over HTTP and rejects a bad argument", async () => {
    const found = await rpc("tools/call", {
      name: "search_jobs",
      arguments: { company: "acme", keyword: "platform", remote: true },
    });
    const result = found.body.result as { isError?: boolean; content?: Array<{ text?: string }> };
    expect(result.isError).toBeUndefined();
    expect(result.content?.[0]?.text).toContain("Platform Engineer");
    expect(result.content?.[0]?.text).toContain("https://boards.greenhouse.io/acme/jobs/7");

    const rejected = await rpc("tools/call", {
      name: "search_jobs",
      arguments: { company: "acme", remote: "sometimes" },
    });
    const failure = rejected.body.result as { isError?: boolean; content?: Array<{ text?: string }> };
    expect(failure.isError).toBe(true);
    expect(failure.content?.[0]?.text?.toLowerCase()).toContain("remote");
  });

  it("calls get_job and list_company_jobs over HTTP", async () => {
    const listed = await rpc("tools/call", {
      name: "list_company_jobs",
      arguments: { company: "acme", ats: "greenhouse" },
    });
    const listResult = listed.body.result as { content?: Array<{ text?: string }> };
    expect(listResult.content?.[0]?.text).toContain("\"total\": 1");

    const detail = await rpc("tools/call", {
      name: "get_job",
      arguments: { ats: "greenhouse", company: "acme", job_id: "7" },
    });
    const jobResult = detail.body.result as { isError?: boolean; content?: Array<{ text?: string }> };
    expect(jobResult.isError).toBeUndefined();
    expect(jobResult.content?.[0]?.text).toContain("Platform Engineer");
    expect(jobResult.content?.[0]?.text).toContain("https://boards.greenhouse.io/acme/jobs/7");
  });

  it("blocks a browser origin that is not this server", async () => {
    const response = await handleMcpRequest(
      new Request("http://127.0.0.1/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          host: "127.0.0.1",
          origin: "https://evil.example",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
    );
    expect(response.status).toBe(403);
  });
});
