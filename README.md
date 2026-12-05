<p align="center"><img src="logo.png" width="128" alt="Direct Apply"></p>

# Direct Apply

Search live openings straight from a company's own hiring page (Greenhouse, Lever, Ashby, Workable) and get the real apply link. Read-only, no keys.

The server id is `job-board-mcp`. The display name is Direct Apply. It does not search LinkedIn, Indeed, or any other aggregator, and it cannot submit an application.

## Quick start

After you deploy, the remote MCP URL is:

`https://job-board-mcp.vercel.app/mcp`

Streamable HTTP, stateless, no API key and no environment variables.

Add it in Grok Bot from **Connect apps → Add a custom connector → Remote HTTPS**, and paste that URL. Leave headers and OAuth empty. Or tell the bot: `Add this MCP server: https://job-board-mcp.vercel.app/mcp` and confirm when it asks. A localhost URL will not connect.

Locally:

```bash
npm install
npm run dev
```

The page is at `/` and the MCP route is `/mcp`. Use the port the dev server prints.

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

`npm run smoke` calls the three tools against live Airbnb (Greenhouse), Spotify (Lever), and Ramp (Ashby). `npx tsx scripts/smoke-workable.ts` does the same for Epignosis on Workable.

To deploy later, create a new Vercel project from this repo (Next.js, Node.js 20 or newer). Do not attach an existing project or domain. The default `*.vercel.app` hostname is enough. Nothing in this repository has been deployed, and it has not been submitted to grok-bot.directory.

## Tools

| Tool | What it does |
| --- | --- |
| `search_jobs` | Search one employer by keyword, location, and remote flag. |
| `get_job` | Full description, department, team, employment type, public compensation, and the real apply URL. |
| `list_company_jobs` | Every open role on that board, as a summary. |

`company` is the board slug or a careers URL on `boards.greenhouse.io`, `jobs.lever.co`, `jobs.ashbyhq.com`, or `apply.workable.com`. A name such as `Airbnb` is tried as `airbnb` on each ATS until one responds. Pass `ats` on `get_job` (required) and on `list_company_jobs` (optional) when you already know the system. `job_id` comes back from the other two tools.

```json
{ "company": "airbnb", "keyword": "engineer", "location": "Berlin", "remote": false }
```

```json
{ "ats": "greenhouse", "company": "airbnb", "job_id": "8365363" }
```

```json
{ "company": "https://jobs.lever.co/spotify", "ats": "lever" }
```

Public endpoints, no key:

| ATS | List | One role |
| --- | --- | --- |
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/{slug}/jobs` | `.../jobs/{id}?pay_transparency=true` |
| Lever | `https://api.lever.co/v0/postings/{slug}?mode=json` | `.../postings/{slug}/{id}` |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true` | Same payload; the role is selected by id |
| Workable | `https://apply.workable.com/api/v1/widget/accounts/{slug}` | Same URL with `?details=true` |

Example slugs: `airbnb`, `spotify`, `ramp`, `epignosis`.

## Limits

- One employer per call. There is no search across companies, and custom career domains are not fetched.
- Keyword words must all appear in the title, department, team, or location. The full description is not searched.
- `remote: true` keeps fully remote roles. Hybrid is not treated as remote. Workable uses its telecommuting flag. Greenhouse uses Workplace Type when the employer publishes one.
- Unknown slugs return a short explanation. Compensation is included only when the employer published it.
- Board lists are cached in memory for about 10 minutes. One role is cached for about 30 minutes. The cache is per server instance.
- About 2 requests per second per ATS host, at most 4 outbound requests at once, a 10-second timeout, and an 8 MB response cap.
- User-Agent: `job-board-mcp/1.0 (read-only; public Greenhouse, Lever, Ashby, and Workable boards)`.

## License

MIT. Copyright (c) 2026 3League. See [LICENSE](LICENSE).
