import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { friendlyToolError } from "../ats/errors";
import { type Ats, isAts } from "../ats/types";
import { getJob, listCompanyJobs, searchJobs } from "../jobs/service";

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const companyField = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .describe(
    "Employer board slug or careers URL. Examples: airbnb, spotify, ramp, epignosis, https://boards.greenhouse.io/airbnb, https://jobs.lever.co/spotify, https://jobs.ashbyhq.com/ramp, https://apply.workable.com/epignosis.",
  );

const atsField = z
  .enum(["greenhouse", "lever", "ashby", "workable"])
  .describe("Public ATS that hosts the board: greenhouse, lever, ashby, or workable.");

function textResult(summary: string, data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: `${summary}\n\n${JSON.stringify(data, null, 2)}`,
      },
    ],
  };
}

function errorResult(error: unknown) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: friendlyToolError(error) }],
  };
}

function requireAts(value: string): Ats {
  if (!isAts(value)) {
    throw new Error('ats must be one of "greenhouse", "lever", "ashby", or "workable".');
  }
  return value;
}

export function createJobBoardServer(): McpServer {
  const server = new McpServer(
    { name: "job-board-mcp", version: "1.0.0", title: "Direct Apply" },
    {
      instructions:
        "Direct Apply reads open roles from one employer's public Greenhouse, Lever, Ashby, or Workable board and returns the real apply link. Pass a board slug or careers URL. Do not use this server for LinkedIn, Indeed, or to submit an application. Every tool is read-only.",
    },
  );

  server.registerTool(
    "search_jobs",
    {
      title: "Search jobs",
      description:
        "Search one employer's public job board by keyword, location, and remote flag. company is a board slug or careers URL; the server tries Greenhouse, Lever, Ashby, and Workable until one responds, then remembers that match. Keyword words must all appear in the title, department, team, or location. remote true keeps fully remote roles only; remote false keeps every other role; omit it to keep both. Returns title, company, location, remote, ats, job id, posted and updated dates, and the employer's apply URL.",
      inputSchema: {
        company: companyField.optional(),
        keyword: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe("Words to match in the title, department, team, or location. Every word must match."),
        location: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe("Case-insensitive substring of the job location, such as Berlin or United States."),
        remote: z
          .boolean()
          .optional()
          .describe("true: fully remote only. false: hide fully remote roles. Omit to include every workplace."),
      },
      annotations: READ_ONLY,
    },
    async ({ company, keyword, location, remote }) => {
      try {
        const result = await searchJobs({ company, keyword, location, remote });
        const summary =
          result.total === 0
            ? `No open roles at ${result.company} (${result.ats}) matched this search.`
            : `${result.total} open ${result.total === 1 ? "role" : "roles"} at ${result.company} (${result.ats}) matched this search.`;
        return textResult(summary, result);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "get_job",
    {
      title: "Get job",
      description:
        "Read one open role from the employer's public board. Returns the description as plain text, department, team, employment type, compensation when the employer published it, and the original apply URL. ats, company, and job_id are required. job_id is the id from search_jobs or list_company_jobs.",
      inputSchema: {
        ats: atsField,
        company: companyField,
        job_id: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .regex(/^[A-Za-z0-9_-]+$/)
          .describe("Role id from search_jobs or list_company_jobs."),
      },
      annotations: READ_ONLY,
    },
    async ({ ats, company, job_id }) => {
      try {
        const job = await getJob(requireAts(ats), company, job_id);
        const summary = `${job.title} at ${job.company} (${job.ats}). Apply: ${job.applyUrl || "URL not published"}`;
        return textResult(summary, job);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_company_jobs",
    {
      title: "List company jobs",
      description:
        "List every open role on one employer's public Greenhouse, Lever, Ashby, or Workable board. Pass company as a slug or careers URL. ats is optional; when it is omitted, the server tries each public board and uses the one that responds. Results are summaries. Call get_job for the full description.",
      inputSchema: {
        company: companyField,
        ats: atsField.optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ company, ats }) => {
      try {
        const result = await listCompanyJobs(company, ats ? requireAts(ats) : undefined);
        const summary = `${result.company} has ${result.total} open ${result.total === 1 ? "role" : "roles"} on ${result.ats}.`;
        return textResult(summary, result);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
