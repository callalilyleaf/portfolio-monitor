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
  for (const file of ["0001", "0002", "0003"]) {
    const sql = await readFile("migrations/" + file + ".sql", "utf8");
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
  await internal("flag", {
    id: "flag",
    repo: "example",
    reason: "private review details",
  });
  await internal("end", { status: "issues" });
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
