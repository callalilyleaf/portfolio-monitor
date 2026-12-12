import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";
import worker from "../worker/index.ts";
const proxy = await getPlatformProxy({ persist: false });
const env = { ...proxy.env, AGENT_SECRET: "test-only" };
const run = crypto.randomUUID();
const post = (path, data, headers = {}) =>
  worker.fetch(
    new Request("https://monitor.test/api/" + path, {
      method: "POST",
      headers,
      body: JSON.stringify(data),
    }),
    env,
  );
const internal = (path, data) =>
  post("internal/" + path + "?run=" + run, data, {
    Authorization: "Bearer test-only",
  });
const network = globalThis.fetch;
try {
  for (const file of [
    "0001.sql",
    "0002.sql",
    "0003.sql",
    "0004_alert_history.sql",
    "0005_alert_recovery.sql",
    "0006_legacy_alert_recovery.sql",
  ]) {
    const sql = await readFile("migrations/" + file, "utf8");
    for (const statement of sql.split(";").filter((s) => s.trim()))
      await env.DB.prepare(statement).run();
  }
  assert.equal((await post("run", { id: run })).status, 403);
  await env.DB.prepare(
    "INSERT INTO runs(id,status,step,beat,started) VALUES(?,'running','Reading GitHub',0,0)",
  )
    .bind(run)
    .run();
  const snapshot = {
    snapshotId: run,
    version: 1,
    publishedAt: new Date().toISOString(),
    projects: [],
  };
  assert.equal((await internal("pending", {})).status, 400);
  assert.equal((await internal("pending", snapshot)).status, 200);
  globalThis.fetch = async () => Response.json({ snapshotId: "previous" });
  assert.equal((await internal("verify", snapshot)).status, 409);
  assert.equal(
    await env.DB.prepare(
      "SELECT value FROM records WHERE key='published'",
    ).first(),
    null,
  );
  globalThis.fetch = async () => Response.json(snapshot);
  assert.equal((await internal("verify", snapshot)).status, 200);
  const issueKey = "42:GitHub MCP get_commit failed (ValidationError)";
  await internal("flag", {
    id: run + "/example",
    repo: "example",
    reason: "Could not verify repository during GitHub MCP get_commit (ValidationError)",
    issueKey,
  });
  await internal("end", { status: "issues" });
  const laterRun = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO runs(id,status,step,beat,started) VALUES(?,'running','Reading GitHub',0,0)",
  )
    .bind(laterRun)
    .run();
  await post("internal/flag?run=" + laterRun, {
    id: laterRun + "/example",
    repo: "example",
    reason: "Could not verify repository during GitHub MCP get_commit (ValidationError)",
    issueKey,
  }, { Authorization: "Bearer test-only" });
  await env.DB.prepare(
    "INSERT INTO records(key,value) VALUES('session/test',?)",
  )
    .bind(JSON.stringify({ token: "test", expiry: Math.floor(Date.now() / 1000) + 60 }))
    .run();
  const ownerView = await (
    await worker.fetch(
      new Request("https://monitor.test/api/overview", {
        headers: { Cookie: "session=test" },
      }),
      env,
    )
  ).json();
  assert.equal(ownerView.flags.length, 1);
  assert.equal(ownerView.flags[0].occurrenceCount, 2);
  assert.equal(ownerView.flags[0].ids.length, 2);
  assert.equal(ownerView.flags[0].recovered, false);
  await post(
    "internal/outcome?run=" + laterRun,
    { repo: "example", outcome: "Ready to publish" },
    { Authorization: "Bearer test-only" },
  );
  const recoveredView = await (
    await worker.fetch(
      new Request("https://monitor.test/api/overview", {
        headers: { Cookie: "session=test" },
      }),
      env,
    )
  ).json();
  assert.equal(recoveredView.flags[0].recovered, true);
  await post(
    "internal/end?run=" + laterRun,
    { status: "issues" },
    { Authorization: "Bearer test-only" },
  );
  const oldAlertRun = crypto.randomUUID();
  const verifiedRun = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO runs(id,status,step,beat,started) VALUES(?,'issues','Completed with issues',-200,-200)",
    ).bind(oldAlertRun),
    env.DB.prepare(
      "INSERT INTO runs(id,status,step,beat,started) VALUES(?,'completed','Up to date',-100,-100)",
    ).bind(verifiedRun),
    env.DB.prepare(
      "INSERT INTO flags(id,repo,reason,resolved,draft,kind,issue_key,occurrence_count,first_seen,last_seen,recovered) VALUES(?, 'legacy-demo','Could not verify repository: pydantic_core.ValidationError',0,'null','content',NULL,1,-200,-200,0)",
    ).bind(oldAlertRun + "/legacy-demo"),
    env.DB.prepare("INSERT INTO outcomes VALUES(?,?,?)").bind(
      verifiedRun,
      "legacy-demo",
      "Ready to publish",
    ),
  ]);
  const recoverySql = await readFile(
    "migrations/0006_legacy_alert_recovery.sql",
    "utf8",
  );
  for (const statement of recoverySql.split(";").filter((s) => s.trim()))
    await env.DB.prepare(statement).run();
  const backfilled = await env.DB.prepare(
    "SELECT kind,recovered FROM flags WHERE repo='legacy-demo'",
  ).first();
  assert.deepEqual(backfilled, { kind: "technical", recovered: 1 });
  const view = await (
    await worker.fetch(new Request("https://monitor.test/api/overview"), env)
  ).json();
  assert.equal(view.published.snapshotId, run);
  assert.equal(view.run.status, "issues");
  assert.ok(!("flags" in view) && !("history" in view));
  assert.equal((await internal("pending", snapshot)).status, 409);
  console.log(
    "Passed: authorization, malformed snapshot, delayed Pages, recovery, private flags, terminal run fencing.",
  );
} finally {
  globalThis.fetch = network;
  await proxy.dispose();
}
