const tools = [
  {
    name: "search_jobs",
    detail:
      "One employer, filtered by keyword, location, and a remote flag. Pass a board slug or a careers URL.",
  },
  {
    name: "get_job",
    detail:
      "Full description as plain text, department, team, employment type, public compensation, and the original apply URL.",
  },
  {
    name: "list_company_jobs",
    detail: "Every open role on that employer's board, as summaries. Use get_job for one description.",
  },
];

const sources = [
  ["Greenhouse", "boards-api.greenhouse.io", "airbnb"],
  ["Lever", "api.lever.co", "spotify"],
  ["Ashby", "api.ashbyhq.com", "ramp"],
  ["Workable", "apply.workable.com", "epignosis"],
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 py-12 sm:px-8 sm:py-16">
      <p className="font-mono text-xs tracking-[0.16em] text-accent uppercase">Read-only MCP server</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Direct Apply</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
        Search live openings straight from a company&apos;s own hiring page (Greenhouse, Lever,
        Ashby, Workable) and get the real apply link. Read-only, no keys.
      </p>

      <section className="mt-10 rounded-2xl border border-line bg-card p-5 sm:p-6">
        <h2 className="text-sm font-medium tracking-wide text-muted uppercase">Endpoint</h2>
        <p className="mt-3 font-mono text-sm sm:text-base">/mcp</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Streamable HTTP, stateless. After you deploy, the URL Grok Bot needs is
          {" "}
          <span className="font-mono text-foreground">https://job-board-mcp.vercel.app/mcp</span>.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Tools</h2>
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card">
          {tools.map((tool) => (
            <li key={tool.name} className="px-5 py-4">
              <p className="font-mono text-sm text-accent">{tool.name}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{tool.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Add it to Grok Bot</h2>
        <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted">
          <li>Deploy this app, then copy the public <span className="font-mono text-foreground">/mcp</span> URL.</li>
          <li>In Grok Bot, open Connect apps and choose Add a custom connector. Pick Remote HTTPS.</li>
          <li>Paste the URL. Leave headers and OAuth empty, then add it.</li>
          <li>
            Or tell the bot:{" "}
            <span className="font-mono text-foreground">Add this MCP server: https://job-board-mcp.vercel.app/mcp</span>
            {" "}and confirm when it asks.
          </li>
        </ol>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Grok Bot calls the server from the internet. A localhost URL will not connect.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Sources</h2>
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card sm:hidden">
          {sources.map(([ats, host, slug]) => (
            <li key={ats} className="px-4 py-3">
              <p className="font-medium">{ats}</p>
              <p className="mt-1 font-mono text-xs text-muted">{host}</p>
              <p className="mt-1 font-mono text-xs">Slug {slug}</p>
            </li>
          ))}
        </ul>
        <div className="mt-4 hidden overflow-hidden rounded-2xl border border-line sm:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-accent-soft text-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">ATS</th>
                <th className="px-4 py-3 font-medium">Public host</th>
                <th className="px-4 py-3 font-medium">Example slug</th>
              </tr>
            </thead>
            <tbody className="bg-card">
              {sources.map(([ats, host, slug]) => (
                <tr key={ats} className="border-t border-line">
                  <td className="px-4 py-3">{ats}</td>
                  <td className="px-4 py-3 font-mono text-sm">{host}</td>
                  <td className="px-4 py-3 font-mono text-sm">{slug}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Limits</h2>
        <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted">
          <li>Board lists are cached in memory for about 10 minutes. A single role is cached for about 30 minutes.</li>
          <li>Each ATS host is limited to about 2 requests a second, with a cap on how many run at once.</li>
          <li>A request gives up after 10 seconds. Very large boards can time out.</li>
          <li>Keyword search looks at the title, department, team, and location, not the full description.</li>
          <li>Remote means fully remote. Hybrid roles stay in the non-remote set. Workable uses its telecommuting flag.</li>
        </ul>
      </section>

      <p className="mt-12 text-sm text-muted">
        Not affiliated with Greenhouse, Lever, Ashby, Workable, or xAI. MIT license, copyright 2026 3League.
      </p>
    </main>
  );
}
