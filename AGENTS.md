# Portfolio Monitor handoff

## Resume here — December 12, 2026

The MVP code is built. The current goal is to connect the owner's accounts and demonstrate the first real manual sync from GitHub through Gemini review, Langfuse tracing and verified publication to the WDD131 portfolio.

The owner is switching the coding assistant to GPT-6 Luna. The application still uses Gemini for writing and reviewing summaries. Teach account setup one step at a time: explain where to click, why the app needs the value, where to store it, and what success looks like. Use provider dashboards or secret prompts for credential entry. Never ask for key values in chat or print them while checking setup.

## Verified starting point

- Monitor repository: `C:\Users\calla\dev\Academic\2026-Junior\DS295RR\portfolio-monitor` (callalilyleaf/portfolio-monitor). Implement the monitor, Python agent and publishing workflow here.
- Portfolio repository: `C:\Users\calla\dev\Academic\2026-Junior\WDD 131 Dynamic Web` (callalilyleaf/WDD131). [Integration PR #1](https://github.com/callalilyleaf/WDD131/pull/1) is merged. Its renderer uses starter cards until a generated snapshot exists.
- Cloudflare D1 was created and all three migrations applied. The real database binding is committed. The deployed React website and Worker share [the monitor origin](https://portfolio-monitor.callalilyleaf-portfolio.workers.dev). Both the homepage and `/api/overview` returned HTTP 200. The overview showed zero projects and no run. Avoid repeating initial provisioning.
- At handoff, Wrangler listed no Worker secrets. GitHub listed no Actions repository secrets or variables and no production sync runs. Recheck names only because the owner may configure these between sessions.
- [Hosted verification](https://github.com/callalilyleaf/portfolio-monitor/actions/runs/48437194147) passed browser, Worker and Python tests and real repository reads. Gemini generation, GitHub developer login, Langfuse ingestion and publication with production credentials still need verification.

## Next session checklist

1. **Answer the owner's pending Langfuse question first.** Create a Langfuse Cloud Hobby project, open its project settings and generate a project API key pair. Put `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in portfolio-monitor's [Actions secrets](https://github.com/callalilyleaf/portfolio-monitor/settings/secrets/actions). Copy the regional API origin shown in Langfuse to the Actions **variable** `LANGFUSE_BASE_URL`. No LangSmith or self-hosted installation is planned.
2. The owner is obtaining a free-tier Gemini key and a fine-grained GitHub public read-only token. Store them as Actions secrets `GEMINI_API_KEY` and `MCP_TOKEN`. Keep paid fallback disabled.
3. Register the GitHub App with the verified monitor origin as homepage and that origin plus `/api/callback` as callback. Disable webhooks. Install on the monitor and WDD131 only. Follow the [README](README.md) for permissions. Set Worker secrets `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`; set Actions variable `APP_ID` (numeric ID), secret `APP_PRIVATE_KEY` (PEM) and variable `MONITOR_URL` (verified origin). Generate one random 32-byte `AGENT_SECRET` and install the identical value in both services.
4. Sign in as the owner and click **Update now**. Monitor the Actions job, heartbeat, flags and private Langfuse trace. Visitors should see only published data and readable activity. Verify the snapshot ID served at [the live JSON endpoint](https://callalilyleaf.github.io/WDD131/portfolio/data/projects.json) matches the successful publication, then check the [portfolio cards, filters and timeline](https://callalilyleaf.github.io/WDD131/portfolio/projects.html).
5. Demonstrate held content and recovery with controlled fixtures. Keep a previous successful version when a draft is held or Pages verification fails. Report which checks were simulated and which ran live.

## Decisions to preserve

- Stay on free tiers. React/TypeScript and the Worker run on Cloudflare, D1 stores durable state, Python runs in GitHub Actions, GitHub MCP reads evidence, and Langfuse Cloud holds private technical traces.
- Discover public, non-fork, non-archived, enabled repositories owned by callalilyleaf with a default-branch commit within six calendar months. First sync covers the previous 30 days. Later summaries start at the last **verified deployed** revision. Eligibility is recalculated each run.
- Describe the real problem, tools including libraries and supported architectural patterns, recent feature changes with commit evidence, and relevant company examples from the versioned first-party source dictionary.
- Use a separate reviewer call. Supported low/moderate explicitness may publish with a private flag. Hold high-severity or unsupported content. Preserve owner text overrides until explicitly restored. Skip unchanged evidence where possible.
- Manual sync and 30-second active-run heartbeats serve different purposes. Every-other-day syncs and manual repository pins are future enhancements. Visitor access is anonymous. GitHub owner login enables update, retry, edit and flag review.
- Preserve SHA-256 support and the pinned-revision read fallback in the agent. Leave the pre-existing untracked `test.py` alone.
