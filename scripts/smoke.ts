import { getJob, listCompanyJobs, searchJobs } from "../src/lib/jobs/service";

type Check = {
  company: string;
  ats: "greenhouse" | "lever" | "ashby";
  keyword: string;
  location?: string;
};

const checks: Check[] = [
  { company: "airbnb", ats: "greenhouse", keyword: "engineer" },
  { company: "spotify", ats: "lever", keyword: "design" },
  { company: "ramp", ats: "ashby", keyword: "engineer", location: "New York" },
];

function stamp(): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "long",
  }).format(new Date());
}

function clip(value: string, max = 320): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max).trimEnd()}…`;
}

async function main(): Promise<void> {
  console.log(`smoke started ${stamp()} (America/Chicago)`);
  let failed = 0;
  for (const check of checks) {
    console.log(`\n== ${check.company} (${check.ats}) ==`);
    try {
      const search = await searchJobs({
        company: `https://${check.ats === "greenhouse" ? "boards.greenhouse.io" : check.ats === "lever" ? "jobs.lever.co" : "jobs.ashbyhq.com"}/${check.company}`,
        keyword: check.keyword,
        location: check.location,
      });
      const first = search.jobs[0];
      console.log(
        JSON.stringify(
          {
            tool: "search_jobs",
            ats: search.ats,
            company: search.company,
            slug: search.slug,
            total: search.total,
            sample: first
              ? {
                  title: first.title,
                  location: first.location,
                  remote: first.remote,
                  jobId: first.jobId,
                  applyUrl: first.applyUrl,
                }
              : null,
          },
          null,
          2,
        ),
      );
      if (!first) throw new Error("search returned no jobs");

      const job = await getJob(search.ats, search.slug, first.jobId);
      console.log(
        JSON.stringify(
          {
            tool: "get_job",
            title: job.title,
            company: job.company,
            ats: job.ats,
            jobId: job.jobId,
            location: job.location,
            remote: job.remote,
            department: job.department,
            team: job.team,
            employmentType: job.employmentType,
            compensation: job.compensation,
            applyUrl: job.applyUrl,
            description: clip(job.description),
          },
          null,
          2,
        ),
      );
      if (!job.applyUrl.startsWith("http")) throw new Error("missing apply URL");
      if (job.description.trim().length < 40) throw new Error("description was unexpectedly short");

      const list = await listCompanyJobs(search.slug, search.ats);
      console.log(
        JSON.stringify(
          {
            tool: "list_company_jobs",
            company: list.company,
            ats: list.ats,
            total: list.total,
            firstThree: list.jobs.slice(0, 3).map((item) => ({
              title: item.title,
              location: item.location,
              remote: item.remote,
              jobId: item.jobId,
              applyUrl: item.applyUrl,
            })),
          },
          null,
          2,
        ),
      );
      if (list.total < 1) throw new Error("list returned no jobs");
    } catch (error) {
      failed += 1;
      console.error(error instanceof Error ? error.message : error);
    }
  }
  console.log(`\nsmoke finished ${stamp()} (America/Chicago)`);
  if (failed > 0) {
    console.error(`${failed} company check(s) failed`);
    process.exitCode = 1;
  }
}

void main();
