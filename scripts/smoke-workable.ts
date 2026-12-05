import { getJob, listCompanyJobs, searchJobs } from "../src/lib/jobs/service";

async function main(): Promise<void> {
  const list = await listCompanyJobs("epignosis", "workable");
  const first = list.jobs[0];
  if (!first) throw new Error("Epignosis returned no jobs");
  const job = await getJob("workable", "epignosis", first.jobId);
  const search = await searchJobs({
    company: "https://apply.workable.com/epignosis",
    keyword: "engineer",
  });
  console.log(
    JSON.stringify(
      {
        list: { company: list.company, total: list.total, title: first.title, applyUrl: first.applyUrl },
        job: {
          title: job.title,
          department: job.department,
          employmentType: job.employmentType,
          applyUrl: job.applyUrl,
          description: job.description.replace(/\s+/g, " ").slice(0, 220),
        },
        search: { ats: search.ats, total: search.total, title: search.jobs[0]?.title ?? null },
      },
      null,
      2,
    ),
  );
}

void main();
