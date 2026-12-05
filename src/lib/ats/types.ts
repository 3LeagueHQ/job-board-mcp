export const ATS_VALUES = ["greenhouse", "lever", "ashby", "workable"] as const;

export type Ats = (typeof ATS_VALUES)[number];

export function isAts(value: string): value is Ats {
  return (ATS_VALUES as readonly string[]).includes(value);
}

export type JobSummary = {
  title: string;
  company: string;
  slug: string;
  location: string;
  remote: boolean;
  ats: Ats;
  jobId: string;
  postedAt: string | null;
  updatedAt: string | null;
  applyUrl: string;
  url: string;
  department: string | null;
  team: string | null;
  employmentType: string | null;
};

export type JobDetail = JobSummary & {
  description: string;
  compensation: string | null;
};

export type Board = {
  ats: Ats;
  slug: string;
  company: string;
  jobs: JobSummary[];
};

export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}
