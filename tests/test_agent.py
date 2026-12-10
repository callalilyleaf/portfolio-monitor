import json
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
import sync


class SyncPolicy(unittest.IsolatedAsyncioTestCase):
    async def run_review(self, severity, supported=True):
        repo = {
            "id": 1,
            "name": "demo",
            "full_name": "callalilyleaf/demo",
            "html_url": "https://github.com/callalilyleaf/demo",
            "language": "Python",
        }
        commit = {
            "sha": "a" * 40,
            "commit": {
                "committer": {"date": "2026-12-09T00:00:00Z"},
                "message": "Add reporting",
            },
        }
        model = AsyncMock()
        model.remaining = 50
        model.ask.side_effect = [
            {
                "description": "Creates reports",
                "technologies": ["Python"],
                "latest": "Added a report.",
            },
            {"supported": supported, "severity": severity, "reason": "Review finding"},
        ]
        with (
            patch.object(
                sync,
                "github",
                side_effect=[
                    [commit],
                    {"tree": [{"type": "blob", "path": "README.md"}]},
                    [commit],
                ],
            ),
            patch.object(sync, "mcp_read", new=AsyncMock(return_value="Reporting")),
            patch.object(sync, "event"),
            patch.object(sync, "flag") as flag,
        ):
            result, held = await sync.draft(
                None,
                repo,
                None,
                None,
                model,
                datetime(2026, 12, 9, tzinfo=timezone.utc),
            )
        return result, held, flag.called

    async def test_high_is_held(self):
        self.assertEqual(await self.run_review("high"), (None, True, True))

    async def test_unsupported_is_held(self):
        self.assertEqual(await self.run_review("none", False), (None, True, True))

    async def test_moderate_publishes_and_flags(self):
        project, held, flag = await self.run_review("moderate")
        self.assertFalse(held)
        self.assertTrue(flag)
        self.assertEqual(project["industry"][0]["company"], "Dropbox")

    def test_calendar_month_boundary(self):
        self.assertEqual(sync.cutoff(datetime(2024, 8, 31)), datetime(2024, 2, 29))
