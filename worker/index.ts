import validSnapshot from "./check-snapshot.js";
interface Env {
  DB: D1Database;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  OWNER_ID: string;
  AGENT_SECRET: string;
}
type Row = {
  id: string;
  status: string;
  step: string;
  started: number;
  beat: number;
  job: string | null;
  trace: string | null;
};
type FlagRow = {
  id: string;
  repo: string;
  reason: string;
  kind: string;
  issue_key: string | null;
  occurrence_count: number;
  first_seen: number | null;
  last_seen: number | null;
  recovered: number;
  draft: string | null;
  created: number | null;
};
type GroupedFlag = {
  id: string;
  ids: string[];
  repo: string;
  reason: string;
  kind: string;
  issueKey: string | null;
  occurrenceCount: number;
  firstSeen: number | null;
  lastSeen: number | null;
  recovered: boolean;
  draft: string | null;
};
const phases = [
  "Reading GitHub",
  "Writing summaries",
  "Checking drafts",
  "Publishing projects",
  "Checking live portfolio",
];
const active = "status IN ('queued','running','verifying')";
const now = () => Math.floor(Date.now() / 1000);
function groupFlags(rows: FlagRow[]) {
  const groups = new Map<string, GroupedFlag>();
  for (const row of rows) {
    const key =
      row.kind === "content"
        ? "content:" + row.id
        : row.issue_key
          ? "issue:" + row.issue_key
          : "legacy:" + row.repo;
    let group = groups.get(key);
    if (!group) {
      group = {
        id: key,
        ids: [],
        repo: row.repo,
        reason: row.reason,
        kind: row.kind,
        issueKey: row.issue_key,
        occurrenceCount: 0,
        firstSeen: row.first_seen ?? row.created,
        lastSeen: row.last_seen ?? row.created,
        recovered: true,
        draft: row.draft,
      };
      groups.set(key, group);
    }
    group.ids.push(row.id);
    group.occurrenceCount += row.occurrence_count || 1;
    group.firstSeen = Math.min(
      group.firstSeen ?? Infinity,
      row.first_seen ?? row.created ?? Infinity,
    );
    group.lastSeen = Math.max(
      group.lastSeen ?? 0,
      row.last_seen ?? row.created ?? 0,
    );
    group.recovered = group.recovered && row.recovered === 1;
    if (row.draft) group.draft = row.draft;
  }
  return [...groups.values()];
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const cookie = (name: string, value: string, age: number) =>
  name +
  "=" +
  value +
  "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
  age;
function redirect(url: string, header: string) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
      "Set-Cookie": header,
      "Cache-Control": "no-store",
    },
  });
}
async function read<T>(db: D1Database, key: string, fallback: T): Promise<T> {
  const row = await db
    .prepare("SELECT value FROM records WHERE key=?")
    .bind(key)
    .first<{ value: string }>();
  return row ? JSON.parse(row.value) : fallback;
}
const put = (db: D1Database, key: string, value: unknown) =>
  db
    .prepare("INSERT OR REPLACE INTO records(key,value) VALUES(?,?)")
    .bind(key, JSON.stringify(value));
async function github(path: string, token: string, body?: unknown) {
  return fetch("https://api.github.com/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "User-Agent": "portfolio-monitor",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function route(req: Request, e: Env) {
  const db = e.DB,
    u = new URL(req.url),
    path = u.pathname.replace("/api/", ""),
    post = req.method === "POST";
  const cookies = Object.fromEntries(
    (req.headers.get("Cookie") || "").split("; ").map((s) => s.split("=")),
  );
  if (path === "login" && !post) {
    if (!e.GITHUB_CLIENT_ID || !e.OWNER_ID)
      return json({ error: "Developer login requires GitHub App setup." }, 503);
    const state = crypto.randomUUID();
    return redirect(
      "https://github.com/login/oauth/authorize?" +
        new URLSearchParams({
          client_id: e.GITHUB_CLIENT_ID,
          state,
          redirect_uri: u.origin + "/api/callback",
        }),
      cookie("state", state, 600),
    );
  }
  if (path === "callback" && !post) {
    if (!cookies.state || cookies.state !== u.searchParams.get("state"))
      return json({ error: "Login expired" }, 403);
    const resp = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: e.GITHUB_CLIENT_ID,
        client_secret: e.GITHUB_CLIENT_SECRET,
        code: u.searchParams.get("code"),
        redirect_uri: u.origin + "/api/callback",
      }),
    });
    const token = (await resp.json<{ access_token?: string }>()).access_token;
    if (!token) return json({ error: "GitHub login failed" }, 403);
    const me = await (await github("user", token)).json<{ id: number }>();
    if (String(me.id) !== e.OWNER_ID || !me.id)
      return json({ error: "Owner access required" }, 403);
    const sid = crypto.randomUUID();
    await put(db, "session/" + sid, { token, expiry: now() + 3600 }).run();
    return redirect("/", cookie("session", sid, 3600));
  }
  const session = await read(db, "session/" + cookies.session, {
      token: "",
      expiry: 0,
    }),
    owner = session.expiry > now();
  const latest = await db
    .prepare("SELECT * FROM runs ORDER BY started DESC LIMIT 1")
    .first<Row>();
  if (path === "overview" && req.method === "GET") {
    const events = latest
      ? (
          await db
            .prepare(
              "SELECT step,created FROM events WHERE run=? ORDER BY created DESC,rowid DESC",
            )
            .bind(latest.id)
            .all()
        ).results
      : [];
    return json({
      owner,
      published: await read(db, "published", { projects: [] }),
      run: latest
        ? {
            status: latest.status,
            step: latest.step,
            beat: latest.beat,
            started: latest.started,
          }
        : null,
      events,
      ...(owner
        ? {
            outcomes: latest
              ? (
                  await db
                    .prepare(
                      "SELECT repo,outcome FROM outcomes WHERE run=? ORDER BY repo",
                    )
                    .bind(latest.id)
                    .all()
                ).results
              : [],
            history: (
              await db
                .prepare("SELECT * FROM runs ORDER BY started DESC LIMIT 30")
                .all()
            ).results,
            flags: groupFlags(
              (
                await db
                  .prepare(
                    "SELECT f.*,r.started AS created FROM flags f LEFT JOIN runs r ON r.id=substr(f.id,1,36) WHERE f.resolved=0 ORDER BY COALESCE(f.last_seen,r.started) DESC,f.rowid DESC",
                  )
                  .all<FlagRow>()
              ).results,
            ),
          }
        : {}),
    });
  }
  if (path.startsWith("internal/")) {
    if (
      !e.AGENT_SECRET ||
      req.headers.get("Authorization") !== "Bearer " + e.AGENT_SECRET
    )
      return json({}, 403);
    const id = u.searchParams.get("run") || "";
    const run = await db
      .prepare("SELECT * FROM runs WHERE id=?")
      .bind(id)
      .first<Row>();
    if (!run || !["running", "queued", "verifying"].includes(run.status))
      return json({ error: "Inactive run" }, 409);
    if (path === "internal/state" && !post)
      return json({
        published: await read(db, "published", null),
        overrides: await read(db, "overrides", {}),
        pending: await read(db, "pending", null),
      });
    if (!post) return json({}, 405);
    const data = await req.json<any>();
    if (path === "internal/outcome") {
      await db
        .prepare("INSERT OR REPLACE INTO outcomes VALUES(?,?,?)")
        .bind(id, data.repo, data.outcome)
        .run();
      if (
        [
          "Ready to publish",
          "Unchanged",
          "Outside activity window",
          "Held for review",
        ].includes(data.outcome)
      )
        await db
          .prepare("UPDATE flags SET recovered=1 WHERE repo=? AND kind='technical' AND resolved=0")
          .bind(data.repo)
          .run();
    } else if (path === "internal/event") {
      if (!phases.includes(data.step)) return json({}, 400);
      await db.batch([
        db
          .prepare("INSERT OR IGNORE INTO events VALUES(?,?,?,?)")
          .bind(data.event, id, data.step, now()),
        db
          .prepare(
            "UPDATE runs SET step=?,status='running',beat=?,job=?,trace=COALESCE(?,trace) WHERE id=?",
          )
          .bind(data.step, now(), String(data.job), data.trace || null, id),
      ]);
    } else if (path === "internal/beat")
      await db
        .prepare("UPDATE runs SET beat=? WHERE id=?")
        .bind(now(), id)
        .run();
    else if (path === "internal/flag")
      await db
        .prepare(
          "INSERT OR REPLACE INTO flags(id,repo,reason,resolved,draft,kind,issue_key,occurrence_count,first_seen,last_seen,recovered) VALUES(?,?,?,0,?,?,?,?,?,?,0)",
        )
        .bind(
          data.id,
          data.repo,
          data.reason,
          JSON.stringify(data.draft ?? null),
          data.kind || "technical",
          data.issueKey || null,
          1,
          now(),
          now(),
        )
        .run();
    else if (path === "internal/pending") {
      if (
        !validSnapshot(data) ||
        data.snapshotId !== id ||
        JSON.stringify(data).length > 750000
      )
        return json({ error: "Invalid snapshot" }, 400);
      await put(db, "pending", data).run();
    } else if (path === "internal/verify") {
      const pending = await read<any>(db, "pending", null);
      if (!pending || pending.snapshotId !== data.snapshotId)
        return json({}, 409);
      const live = await fetch(
        "https://callalilyleaf.github.io/WDD131/portfolio/data/projects.json?v=" +
          crypto.randomUUID(),
        { cache: "no-store" },
      );
      if (
        !live.ok ||
        JSON.stringify(await live.json()) !== JSON.stringify(pending)
      )
        return json({ error: "Awaiting Pages" }, 409);
      await db.batch([put(db, "published", pending), put(db, "pending", null)]);
    } else if (path === "internal/end") {
      if (!["completed", "failed", "issues", "deferred"].includes(data.status))
        return json({}, 400);
      await db
        .prepare("UPDATE runs SET status=?,step=?,beat=? WHERE id=?")
        .bind(
          data.status,
          (
            {
              completed: "Up to date",
              failed: "Update failed",
              issues: "Completed with issues",
              deferred: "Update deferred",
            } as Record<string, string>
          )[data.status],
          now(),
          id,
        )
        .run();
    } else return json({}, 404);
    return json({ ok: true });
  }
  if (!owner || !post || req.headers.get("Origin") !== u.origin)
    return json({}, 403);
  if (path === "logout") {
    await db
      .prepare("DELETE FROM records WHERE key=?")
      .bind("session/" + cookies.session)
      .run();
    return json({ ok: true });
  }
  const data = await req.json<any>();
  if (path === "run") {
    if (latest && ["queued", "running", "verifying"].includes(latest.status))
      return json({ id: latest.id });
    const id = String(data.id);
    if (!/^[a-f0-9-]{36}$/.test(id)) return json({}, 400);
    const inserted = await db
      .prepare(
        "INSERT OR IGNORE INTO runs(id,status,step,started,beat) VALUES(?,'queued','Waiting for runner',?,?)",
      )
      .bind(id, now(), now())
      .run();
    if (inserted.meta.changes) {
      const response = await github(
        "repos/callalilyleaf/portfolio-monitor/actions/workflows/sync.yml/dispatches",
        session.token,
        { ref: "main", inputs: { run: id } },
      );
      if (!response.ok) {
        await db
          .prepare(
            "UPDATE runs SET status='failed',step='GitHub could not start the update' WHERE id=?",
          )
          .bind(id)
          .run();
        return json({ error: "Dispatch failed" }, 502);
      }
    }
    return json({ id });
  }
  if (path === "resolve") {
    const ids: string[] = Array.isArray(data.ids) ? data.ids : [data.id];
    await db.batch(
      ids
        .filter((id) => typeof id === "string")
        .map((id) => db.prepare("UPDATE flags SET resolved=1 WHERE id=?").bind(id)),
    );
    return json({ ok: true });
  }
  if (path === "edit") {
    if (!/^\d+$/.test(data.id)) return json({}, 400);
    if (data.restore)
      await db
        .prepare(
          "UPDATE records SET value=json_remove(value,?) WHERE key='overrides'",
        )
        .bind('$."' + data.id + '"')
        .run();
    else {
      if (
        ![data.description, data.latest].every(
          (v) => typeof v === "string" && v.length <= 3000 && v.trim(),
        )
      )
        return json({}, 400);
      await db
        .prepare(
          "INSERT INTO records(key,value) VALUES('overrides',json_object(?,json(?))) ON CONFLICT(key) DO UPDATE SET value=json_patch(records.value,excluded.value)",
        )
        .bind(
          data.id,
          JSON.stringify({
            description: data.description,
            latest: data.latest,
          }),
        )
        .run();
    }

    return json({ ok: true });
  }
  return json({}, 404);
}
export default {
  async fetch(req: Request, e: Env) {
    try {
      return await route(req, e);
    } catch {
      return json({ error: "Request could not be completed" }, 503);
    }
  },
  async scheduled(_: unknown, e: Env) {
    const stale = await e.DB.prepare(
      "SELECT * FROM runs WHERE " + active + " AND beat<?",
    )
      .bind(now() - 120)
      .all<Row>();
    for (const r of stale.results) {
      let failed = now() - r.started > 1800;
      if (r.job && /^\d+$/.test(r.job)) {
        const res = await fetch(
          "https://api.github.com/repos/callalilyleaf/portfolio-monitor/actions/runs/" +
            r.job,
          { headers: { "User-Agent": "portfolio-monitor" } },
        );
        if (res.ok)
          failed ||=
            (await res.json<{ status: string }>()).status === "completed";
      }
      await e.DB.prepare(
        "UPDATE runs SET step=?,status=? WHERE id=? AND beat=? AND " + active,
      )
        .bind(
          failed
            ? "Update interrupted"
            : "Connection lost; checking job status",
          failed ? "failed" : r.status,
          r.id,
          r.beat,
        )
        .run();
    }
    await e.DB.prepare(
      "DELETE FROM records WHERE key LIKE 'session/%' AND json_extract(value,'$.expiry')<?",
    )
      .bind(now())
      .run();
  },
};
