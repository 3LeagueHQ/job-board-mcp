import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BoardNotFoundError, CompanyRequiredError, InputError, JobNotFoundError } from "../ats/errors";
import { resetForTests } from "../reset";
import { getJob, listCompanyJobs, searchJobs } from "./service";

const greenhouseList = {
  jobs: [
    {
      id: 101,
      title: "Backend Engineer",
      absolute_url: "https://boards.greenhouse.io/acme/jobs/101",
      location: { name: "Berlin, Germany" },
      updated_at: "2026-12-01T00:00:00.000Z",
      first_published: "2026-11-01T00:00:00.000Z",
      company_name: "Acme",
      metadata: [{ name: "Workplace Type", value: "Hybrid" }],
    },
    {
      id: 102,
      title: "Support Specialist",
      absolute_url: "https://boards.greenhouse.io/acme/jobs/102",
      location: { name: "Remote - US" },
      updated_at: "2026-12-02T00:00:00.000Z",
      first_published: "2026-10-01T00:00:00.000Z",
      company_name: "Acme",
      metadata: [{ name: "Workplace Type", value: "Remote" }],
    },
  ],
};

const greenhouseJob = {
  ...greenhouseList.jobs[0],
  content: "&lt;p&gt;Build &amp; ship APIs.&lt;/p&gt;",
  departments: [{ name: "Engineering" }],
  pay_input_ranges: [
    { min_cents: 10000000, max_cents: 15000000, currency_type: "USD", title: "Base" },
  ],
};

const leverBoard = [
  {
    id: "job-1",
    text: "Product Designer",
    hostedUrl: "https://jobs.lever.co/demo/job-1",
    applyUrl: "https://jobs.lever.co/demo/job-1/apply",
    workplaceType: "remote",
    createdAt: 1700000000000,
    categories: {
      commitment: "Full-time",
      department: "Design",
      location: "New York",
      team: "Brand",
      allLocations: ["New York", "London"],
    },
    descriptionPlain: "Design the product people use every day.",
    lists: [{ text: "Requirements", content: "<li>A portfolio</li>" }],
    salaryDescriptionPlain: "$120,000-$140,000",
  },
];

const ashbyBoard = {
  jobs: [
    {
      id: "ash-1",
      title: "Security Engineer",
      location: "New York, NY",
      department: "Engineering",
      team: "Security",
      employmentType: "FullTime",
      workplaceType: "Hybrid",
      isRemote: true,
      isListed: true,
      publishedAt: "2026-04-07T00:00:00.000Z",
      jobUrl: "https://jobs.ashbyhq.com/rampco/ash-1",
      applyUrl: "https://jobs.ashbyhq.com/rampco/ash-1/application",
      descriptionPlain: "Secure the cloud platform and respond to incidents.",
      shouldDisplayCompensationOnJobPostings: true,
      compensation: { compensationTierSummary: "$200K – $240K" },
      secondaryLocations: [{ location: "Remote (US)" }],
    },
    {
      id: "ash-2",
      title: "Office Manager",
      location: "London",
      workplaceType: "OnSite",
      isListed: true,
      descriptionPlain: "Run the London office.",
      shouldDisplayCompensationOnJobPostings: false,
      compensation: { compensationTierSummary: "Hidden" },
      jobUrl: "https://jobs.ashbyhq.com/rampco/ash-2",
      applyUrl: "https://jobs.ashbyhq.com/rampco/ash-2/application",
    },
  ],
};

const workableBoard = {
  name: "Epignosis",
  jobs: [
    {
      shortcode: "ABC123",
      title: "Engineering Team Lead",
      city: "Athens",
      country: "Greece",
      telecommuting: false,
      department: "Engineering",
      employment_type: "Full-time",
      application_url: "https://apply.workable.com/j/ABC123/apply",
      url: "https://apply.workable.com/j/ABC123",
      created_at: "2026-11-27",
      published_on: "2026-11-27",
    },
  ],
};

const calls: string[] = [];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function installFetch(): void {
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/jobs/999")) return Promise.resolve(json({ status: 404 }, 404));
    if (url.includes("/jobs/101")) return Promise.resolve(json(greenhouseJob));
    if (url.includes("boards-api.greenhouse.io/v1/boards/acme/jobs")) {
      return Promise.resolve(json(greenhouseList));
    }
    if (url.includes("api.lever.co/v0/postings/demo/job-1")) return Promise.resolve(json(leverBoard[0]));
    if (url.includes("api.lever.co/v0/postings/demo")) return Promise.resolve(json(leverBoard));
    if (url.includes("api.ashbyhq.com/posting-api/job-board/rampco")) {
      return Promise.resolve(json(ashbyBoard));
    }
    if (url.includes("apply.workable.com/api/v1/widget/accounts/epignosis")) {
      const detailed = url.includes("details=true");
      return Promise.resolve(
        json({
          ...workableBoard,
          jobs: workableBoard.jobs.map((job) =>
            detailed ? { ...job, description: "<p>Lead the engineering team.</p>" } : job,
          ),
        }),
      );
    }
    return Promise.resolve(new Response("Not Found", { status: 404, headers: { "content-type": "text/plain" } }));
  });
}

beforeEach(() => {
  calls.length = 0;
  resetForTests();
  installFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("search_jobs", () => {
  it("filters by keyword, location, and remote on a Greenhouse board", async () => {
    const byKeyword = await searchJobs({
      company: "https://boards.greenhouse.io/acme",
      keyword: "backend engineer",
    });
    expect(byKeyword.company).toBe("Acme");
    expect(byKeyword.ats).toBe("greenhouse");
    expect(byKeyword.jobs.map((job) => job.jobId)).toEqual(["101"]);
    expect(byKeyword.jobs[0]).toMatchObject({
      title: "Backend Engineer",
      location: "Berlin, Germany",
      remote: false,
      applyUrl: "https://boards.greenhouse.io/acme/jobs/101",
    });

    const byLocation = await searchJobs({
      company: "https://boards.greenhouse.io/acme",
      location: "berlin",
    });
    expect(byLocation.jobs.map((job) => job.jobId)).toEqual(["101"]);

    const remoteOnly = await searchJobs({
      company: "https://boards.greenhouse.io/acme",
      remote: true,
    });
    expect(remoteOnly.jobs.map((job) => job.title)).toEqual(["Support Specialist"]);
    expect(remoteOnly.jobs[0]?.remote).toBe(true);
  });

  it("does not treat an Ashby hybrid role as remote", async () => {
    const result = await searchJobs({
      company: "https://jobs.ashbyhq.com/rampco",
      keyword: "engineer",
      remote: true,
    });
    expect(result.total).toBe(0);
    const hybrid = await searchJobs({
      company: "https://jobs.ashbyhq.com/rampco",
      location: "New York",
    });
    expect(hybrid.jobs[0]).toMatchObject({
      jobId: "ash-1",
      remote: false,
      location: "New York, NY; Remote (US)",
      employmentType: "Full-time",
    });
  });

  it("resolves a slug by trying each ATS and explains a miss", async () => {
    const found = await searchJobs({ company: "Acme", keyword: "support" });
    expect(found.ats).toBe("greenhouse");
    expect(found.jobs).toHaveLength(1);
    await expect(searchJobs({ company: "missing-co" })).rejects.toBeInstanceOf(BoardNotFoundError);
    await expect(searchJobs({ company: "missing-co" })).rejects.toThrow(/Greenhouse, Lever, Ashby, or Workable/);
  });

  it("requires a company and rejects aggregator URLs", async () => {
    await expect(searchJobs({})).rejects.toBeInstanceOf(CompanyRequiredError);
    await expect(searchJobs({ company: "https://www.indeed.com/acme" })).rejects.toBeInstanceOf(
      InputError,
    );
  });

  it("uses the list cache for a second search", async () => {
    await searchJobs({ company: "https://boards.greenhouse.io/acme", keyword: "engineer" });
    const afterFirst = calls.length;
    await searchJobs({ company: "https://boards.greenhouse.io/acme", keyword: "support" });
    expect(calls.length).toBe(afterFirst);
  });
});

describe("get_job", () => {
  it("returns plain text, compensation, and the apply URL", async () => {
    const job = await getJob("greenhouse", "acme", "101");
    expect(job.description).toContain("Build & ship APIs.");
    expect(job.description).not.toContain("<");
    expect(job.compensation).toBe("100,000–150,000 USD (Base)");
    expect(job.department).toBe("Engineering");
    expect(job.applyUrl).toBe("https://boards.greenhouse.io/acme/jobs/101");
    expect(job.postedAt).toBe("2026-11-01T00:00:00.000Z");
  });

  it("reads a Lever posting with department, team, and pay", async () => {
    const job = await getJob("lever", "demo", "job-1");
    expect(job.title).toBe("Product Designer");
    expect(job.remote).toBe(true);
    expect(job.department).toBe("Design");
    expect(job.team).toBe("Brand");
    expect(job.employmentType).toBe("Full-time");
    expect(job.compensation).toBe("$120,000-$140,000");
    expect(job.applyUrl).toContain("/apply");
    expect(job.description).toContain("Design the product");
    expect(job.description).toContain("A portfolio");
  });

  it("hides Ashby compensation when the employer turned display off", async () => {
    const hidden = await getJob("ashby", "rampco", "ash-2");
    expect(hidden.compensation).toBeNull();
    expect(hidden.remote).toBe(false);
    const shown = await getJob("ashby", "rampco", "ash-1");
    expect(shown.compensation).toBe("$200K – $240K");
  });

  it("loads a Workable description from the public widget", async () => {
    const job = await getJob("workable", "epignosis", "ABC123");
    expect(job.company).toBe("Epignosis");
    expect(job.location).toBe("Athens, Greece");
    expect(job.remote).toBe(false);
    expect(job.applyUrl).toBe("https://apply.workable.com/j/ABC123/apply");
    expect(job.description).toContain("Lead the engineering team.");
  });

  it("distinguishes a missing role from a missing board", async () => {
    await expect(getJob("greenhouse", "acme", "999")).rejects.toBeInstanceOf(JobNotFoundError);
    await expect(getJob("lever", "missing-co", "job-1")).rejects.toBeInstanceOf(BoardNotFoundError);
    await expect(getJob("greenhouse", "acme", "bad id")).rejects.toBeInstanceOf(InputError);
  });

  it("caches job detail", async () => {
    await getJob("greenhouse", "acme", "101");
    const afterFirst = calls.length;
    await getJob("greenhouse", "acme", "101");
    expect(calls.length).toBe(afterFirst);
  });
});

describe("list_company_jobs", () => {
  it("lists every open Greenhouse role", async () => {
    const result = await listCompanyJobs("acme", "greenhouse");
    expect(result.company).toBe("Acme");
    expect(result.total).toBe(2);
    expect(result.jobs.map((job) => job.jobId)).toEqual(["102", "101"]);
    expect(result.jobs[0]).toMatchObject({
      ats: "greenhouse",
      remote: true,
      applyUrl: "https://boards.greenhouse.io/acme/jobs/102",
    });
  });

  it("lists a Lever board with the employer apply URL", async () => {
    const result = await listCompanyJobs("https://jobs.lever.co/demo", "lever");
    expect(result.ats).toBe("lever");
    expect(result.total).toBe(1);
    expect(result.jobs[0]?.applyUrl).toBe("https://jobs.lever.co/demo/job-1/apply");
    expect(result.jobs[0]?.postedAt).toBe(new Date(1700000000000).toISOString());
  });

  it("lists a Workable board by slug and ats", async () => {
    const result = await listCompanyJobs("epignosis", "workable");
    expect(result.company).toBe("Epignosis");
    expect(result.jobs[0]).toMatchObject({
      jobId: "ABC123",
      department: "Engineering",
      employmentType: "Full-time",
      remote: false,
    });
  });

  it("says when the company is not on the ATS you named", async () => {
    await expect(listCompanyJobs("missing-co", "ashby")).rejects.toThrow(/No public ashby board/);
  });
});
