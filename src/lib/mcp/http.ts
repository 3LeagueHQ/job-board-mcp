import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { createJobBoardServer } from "./server";

const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function originBlocked(request: Request): Response | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  let hostname = "";
  try {
    hostname = new URL(origin).hostname;
  } catch {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Origin is not allowed." }, id: null },
      { status: 403 },
    );
  }
  const host = (request.headers.get("host") ?? "").split(":")[0] ?? "";
  const allowed = hostname === host || hostname === "localhost" || hostname === "127.0.0.1";
  if (allowed) return null;
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Origin is not allowed." }, id: null },
    { status: 403 },
  );
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const blocked = originBlocked(request);
  if (blocked) return withCors(blocked);

  const server = createJobBoardServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  return withCors(response);
}
