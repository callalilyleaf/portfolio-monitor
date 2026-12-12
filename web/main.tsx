import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import companyReference from "../knowledge/companies.json";
import "./style.css";
type Project = {
  id: string;
  title: string;
  description: string;
  latest: string;
  url: string;
  date: string;
  tags: string[];
  evidence: string[];
  industry: {
    company: string;
    companyId?: string;
    rank?: number;
    companyIcon?: string;
    technology: string;
    use: string;
    url: string;
  }[];
};
type Run = {
  id: string;
  status: string;
  step: string;
  started: number;
  beat: number;
  trace?: string;
};
type Flag = {
  id: string;
  ids: string[];
  repo: string;
  reason: string;
  kind: string;
  occurrenceCount: number;
  firstSeen: number | null;
  lastSeen: number | null;
  recovered: boolean;
  draft?: string;
};
type View = {
  owner: boolean;
  published: { projects: Project[]; publishedAt?: string };
  run: Run | null;
  events: { step: string; created: number }[];
  outcomes?: { repo: string; outcome: string }[];
  history?: Run[];
  flags?: Flag[];
};
const date = (time: string | number) =>
  new Date(typeof time === "number" ? time * 1000 : time).toLocaleString();
const companyIconById: Record<string, string> = {};
for (const company of [
  ...companyReference.companies,
  ...companyReference.additionalExampleCompanies,
]) {
  if (company.iconPath) companyIconById[company.id] = company.iconPath;
}
function industryLogos(project: Project) {
  const logos = new Map<
    string,
    { company: string; icon: string; source: string }
  >();
  for (const example of project.industry) {
    const icon =
      example.companyIcon ||
      (example.companyId ? companyIconById[example.companyId] : undefined);
    if (icon && example.companyId && !logos.has(example.companyId))
      logos.set(example.companyId, {
        company: example.company,
        icon,
        source: example.url,
      });
  }
  return [...logos.values()];
}
function App() {
  const [data, set] = useState<View | null>(null),
    [message, notice] = useState(""),
    [busy, lock] = useState(false),
    [starting, setStarting] = useState(false),
    [showAllActivity, setShowAllActivity] = useState(false),
    [edit, editing] = useState<Project | null>(null);
  async function refresh() {
    const r = await fetch("/api/overview");
    if (!r.ok) throw Error("The monitor is temporarily unavailable.");
    set(await r.json());
  }
  const active =
    data?.run && ["running", "queued", "verifying"].includes(data.run.status);
  const updating = starting || !!active;
  const activity = data?.events ?? [];
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) refresh().catch((e) => notice(e.message));
    };
    tick();
    let t = setInterval(tick, active ? 15000 : 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [!!active]);
  async function action(path: string, body: unknown = {}) {
    lock(true);
    if (path === "run") {
      setStarting(true);
      notice("");
    }
    try {
      const r = await fetch("/api/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok)
        throw Error(
          ((await r.json()) as { error?: string }).error ||
            "Request failed. Please sign in again.",
        );
      await refresh();
      editing(null);
      if (path === "run") setStarting(false);
      notice(
        path === "edit"
          ? "Saved. Run an update to review and publish."
          : path === "resolve"
            ? "Flag acknowledged."
            : "",
      );
    } catch (e) {
      if (path === "run") setStarting(false);
      notice(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <header>
        <strong>
          Ivan Cheng <span>/ Project observatory</span>
        </strong>
        <div className="header-actions">
          {data?.owner && (
            <a
              className="button-link"
              href="https://us.cloud.langfuse.com/project/cmxkp5w2902ahad0kkajdvf0y/traces"
              target="_blank"
              rel="noopener noreferrer"
            >
              Langfuse Trace
            </a>
          )}
          {data?.owner ? (
            <button onClick={() => action("logout")}>Sign out</button>
          ) : (
            <a href="/api/login">Developer login</a>
          )}
        </div>
      </header>
      <main>
        <section className="heading">
          <div>
            <small>PORTFOLIO MONITOR</small>
            <h1>Project activity</h1>
            <p>
              {data?.published.publishedAt
                ? "Last published " + date(data.published.publishedAt)
                : "Awaiting the first verified publication"}
            </p>
          </div>
          {data?.owner && (
            <button
              disabled={busy || !!active}
              onClick={() => action("run", { id: crypto.randomUUID() })}
            >
              {updating
                ? "Update in progress"
                : data.run?.status === "failed"
                  ? "Retry update"
                  : "Update now"}
            </button>
          )}
        </section>
        <p
          className="run-status"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {updating ? (
            <>
              <span className="spinner" aria-hidden="true" />
              <span>
                {active ? data?.run?.step : "Starting update"} · This usually
                takes about a minute.
              </span>
            </>
          ) : (
            message
          )}
        </p>
        {data?.owner && !!data.flags?.length && (
          <section className="flags">
            <h2>Needs attention</h2>
            {data.flags.map((f) => (
              <div key={f.id}>
                <strong>{f.repo}</strong>
                {f.occurrenceCount > 1 && (
                  <small> {f.occurrenceCount} occurrences</small>
                )}
                <p>{f.reason}</p>
                {f.lastSeen && (
                  <p>
                    <small>Last seen {date(f.lastSeen)}</small>
                  </p>
                )}
                {f.recovered && <p>Verified recovered in a later update.</p>}
                {f.draft && JSON.parse(f.draft) && (
                  <details>
                    <summary>Review held draft</summary>
                    <p>{JSON.parse(f.draft).description}</p>
                    <p>{JSON.parse(f.draft).latest}</p>
                    <button onClick={() => editing(JSON.parse(f.draft!))}>
                      Edit draft
                    </button>
                  </details>
                )}
                <button
                  disabled={busy}
                  onClick={() => action("resolve", { ids: f.ids })}
                >
                  Acknowledge
                </button>
              </div>
            ))}
          </section>
        )}
        <div className="layout">
          <section>
            <h2>Projects</h2>
            {!data ? (
              <p>Loading projects…</p>
            ) : !data.published.projects.length ? (
              <p>Projects will appear after the first successful update.</p>
            ) : (
              data.published.projects.map((p) => (
                <article key={p.id}>
                  {(() => {
                    const companyLogos = industryLogos(p);
                    return (
                      <>
                  <h3>
                    <a href={p.url}>{p.title} ↗</a>
                  </h3>
                  <p>{p.description}</p>
                  <div>
                    {p.tags.map((t) => (
                      <span className="tag" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                  <h4>Latest change</h4>
                  <p>{p.latest}</p>
                  <small>{date(p.date)}</small>
                  <details>
                    <summary>Sources and industry examples</summary>
                    {p.evidence.map((url) => (
                      <p key={url}>
                        <a href={url}>{url.split("/").slice(-2).join("/")}</a>
                      </p>
                    ))}
                    {p.industry.map((i) => (
                      <p key={i.url}>
                        <a href={i.url}>{i.company}</a>
                        {i.rank && <small> · US tech rank {i.rank}</small>} · {i.use}
                      </p>
                    ))}
                  </details>
                  {data.owner && (
                    <button onClick={() => editing({ ...p })}>Edit text</button>
                  )}
                        {!!companyLogos.length && (
                          <div
                            className="industry-companies"
                            aria-label="Companies using these skills"
                          >
                            <small>Industry examples</small>
                            <div>
                              {companyLogos.map((company) => (
                                <a
                                  className="company-logo"
                                  href={company.source}
                                  key={company.company}
                                  aria-label={`${company.company} technology example`}
                                  title={company.company}
                                >
                                  <img
                                    src={company.icon}
                                    alt={company.company}
                                  />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </article>
              ))
            )}
          </section>
          <aside>
            <h2>Update activity</h2>
            <article>
              <strong>{data?.run?.step || "Idle"}</strong>
              <p>
                {data?.run
                  ? "Started " + date(data.run.started)
                  : "Waiting for a manual update."}
              </p>
              <ol>
                {activity.slice(0, 5).map((e, i) => (
                  <li key={i}>
                    {e.step} <small>{date(e.created)}</small>
                  </li>
                ))}
              </ol>
              {activity.length > 5 && (
                <details
                  open={showAllActivity}
                  onToggle={(event) =>
                    setShowAllActivity(event.currentTarget.open)
                  }
                >
                  <summary>Show all activity ({activity.length})</summary>
                  <ol>
                    {activity.slice(5).map((e, i) => (
                      <li key={i + 5}>
                        {e.step} <small>{date(e.created)}</small>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </article>
            {data?.owner && (
              <details>
                <summary>Run history and traces</summary>
                {data.outcomes?.map((o) => (
                  <p key={o.repo}>
                    <strong>{o.repo}</strong> {o.outcome}
                  </p>
                ))}
                {data.history?.map((r) => (
                  <p key={r.id}>
                    {date(r.started)} · {r.status}{" "}
                    {r.trace && <a href={r.trace}>Langfuse trace</a>}
                  </p>
                ))}
              </details>
            )}
          </aside>
        </div>
        {edit && (
          <section className="editor">
            <h2>Edit {edit.title}</h2>
            <label>
              Problem solved
              <textarea
                value={edit.description}
                onChange={(e) =>
                  editing({ ...edit, description: e.target.value })
                }
              />
            </label>
            <label>
              Latest change
              <textarea
                value={edit.latest}
                onChange={(e) => editing({ ...edit, latest: e.target.value })}
              />
            </label>
            <button disabled={busy} onClick={() => action("edit", edit)}>
              Save override
            </button>{" "}
            <button
              disabled={busy}
              onClick={() => action("edit", { id: edit.id, restore: true })}
            >
              Restore generated text
            </button>{" "}
            <button onClick={() => editing(null)}>Cancel</button>
          </section>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
