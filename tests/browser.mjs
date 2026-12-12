import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" },
);
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const p = {
    id: "42",
    title: "Research notes",
    description: "Finds papers.",
    latest: "Adds citations.",
    url: "https://github.com/callalilyleaf/demo",
    date: "2026-12-09",
    tags: ["Python"],
    evidence: [],
    industry: [
      {
        company: "Dropbox",
        companyId: "dropbox",
        technology: "Python",
        use: "Supports a real product feature.",
        url: "https://example.com/source",
      },
    ],
  };
  let owner = false;
  await page.route("https://monitor.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/overview") {
      return route.fulfill({
        json: {
          owner,
          published: { projects: [p] },
          run: null,
          events: Array.from({ length: 6 }, (_, i) => ({
            step: `Step ${6 - i}`,
            created: 1765238400 - i,
          })),
          history: [],
          flags: [],
        },
      });
    }
    const file = resolve("dist", "." + (path === "/" ? "/index.html" : path));
    return route.fulfill({
      body: await readFile(file),
      contentType: {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".png": "image/png",
        ".svg": "image/svg+xml",
      }[extname(file)],
    });
  });
  await page.goto("https://monitor.test");
  await page.getByText("Finds papers.").waitFor();
  const companyLogo = page.locator(".company-logo img");
  await companyLogo.waitFor();
  assert.equal(await companyLogo.getAttribute("alt"), "Dropbox");
  const imageState = await companyLogo.evaluate((img) => ({
    source: img.getAttribute("src"),
    complete: img instanceof HTMLImageElement && img.complete,
    naturalWidth: img instanceof HTMLImageElement ? img.naturalWidth : 0,
  }));
  assert.ok(imageState.complete && imageState.naturalWidth > 0, JSON.stringify(imageState));
  assert.equal(await page.locator(".company-icon").count(), 0);
  assert.equal(await page.locator("aside li:visible").count(), 5);
  await page.getByText("Step 6").waitFor();
  assert.equal(await page.getByText("Step 1").isVisible(), false);
  await page.getByText("Show all activity (6)").click();
  await page.getByText("Step 1").waitFor();
  assert.equal(await page.locator("aside li:visible").count(), 6);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await page.waitForTimeout(50);
  assert.equal(await page.locator("aside li:visible").count(), 6);
  await page.getByText("Show all activity (6)").click();
  assert.equal(await page.locator("aside li:visible").count(), 5);
  assert.equal(
    await page.getByRole("button", { name: "Update now" }).count(),
    0,
  );
  assert.equal(await page.getByRole("link", { name: "Langfuse Trace" }).count(), 0);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  owner = true;
  await page.reload();
  const traceLink = page.getByRole("link", { name: "Langfuse Trace" });
  await traceLink.waitFor();
  assert.equal(
    await traceLink.getAttribute("href"),
    "https://us.cloud.langfuse.com/project/cmxkp5w2902ahad0kkajdvf0y/traces",
  );
  assert.equal(await page.getByRole("button", { name: "Sign out" }).count(), 1);
  await page.getByRole("button", { name: "Edit text" }).click();
  await page.getByLabel("Problem solved").fill("Edited description");
  await page.getByRole("button", { name: "Cancel" }).click();
  if (process.env.PORTFOLIO_ROOT) {
    await page.route("https://portfolio.test/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("data/projects.json"))
        return route.fulfill({
          json: {
            version: 1,
            projects: [{ ...p, description: "<b>plain text</b>" }],
            monitorUrl: "https://monitor.test",
          },
        });
      try {
        return await route.fulfill({
          body: await readFile(resolve(process.env.PORTFOLIO_ROOT, "." + path)),
          contentType:
            {
              ".html": "text/html",
              ".js": "text/javascript",
              ".css": "text/css",
            }[extname(path)] || "application/octet-stream",
        });
      } catch {
        return route.fulfill({ status: 404 });
      }
    });
    await page.goto("https://portfolio.test/portfolio/projects.html", {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("#projectsGrid")
      .getByText("<b>plain text</b>")
      .waitFor();
    await page.locator("#heroSearch").fill("missing");
    await page.locator("#noResults").waitFor();
    await page.locator("#modeSwitch").click();
    await page
      .locator("#projectTimeline")
      .getByText("Research notes")
      .waitFor();
  }
  console.log("Browser smoke checks passed.");
} finally {
  await browser.close();
}
