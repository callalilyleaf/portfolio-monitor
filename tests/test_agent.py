import json
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from pydantic_core import ValidationError as PydanticValidationError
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

    def test_industry_aliases_and_legacy_technology_names(self):
        examples = sync.industry_examples(["TS", "React.js"])
        self.assertEqual(
            {(item["technology"], item["company"]) for item in examples},
            {("TypeScript", "Dropbox"), ("React", "Meta")},
        )
        self.assertTrue(all(item["companyIcon"].startswith("/company-icons/") for item in examples))

    def test_unknown_technology_has_no_company_claim(self):
        self.assertEqual(sync.industry_examples(["Unknown Framework"]), [])

    def test_normalize_nested_json_summary_shapes(self):
        summary = {
            "description": "Solves a problem.",
            "technologies": ["Python"],
            "latest": "Adds a feature.",
        }
        self.assertEqual(
            sync.normalize_summary(json.dumps(summary), "Python", True),
            sync.normalize_summary([summary], "Python", True),
        )

    def test_normalize_reports_summary_root_type_without_response_text(self):
        with self.assertRaisesRegex(sync.SummaryFormatError, "received list"):
            sync.normalize_summary(["not a summary"], "Python", True)

    async def test_mcp_commit_validation_uses_read_only_rest_fallback(self):
        error = PydanticValidationError.from_exception_data(
            "CommitResult", [{"type": "missing", "loc": ("sha",), "input": {}}]
        )

        class InvalidMcpSession:
            async def call_tool(self, *_):
                raise error

        with patch.object(
            sync,
            "github",
            return_value={"sha": "a" * 40, "commit": {"message": "Change"}, "files": []},
        ) as rest:
            result = await sync.mcp_read(
                InvalidMcpSession(), "get_commit", "demo", sha="a" * 40
            )
        self.assertIn("Change", result)
        rest.assert_called_once()

    async def test_mcp_file_validation_uses_read_only_rest_fallback(self):
        error = PydanticValidationError.from_exception_data(
            "FileResult", [{"type": "missing", "loc": ("content",), "input": {}}]
        )

        class InvalidMcpSession:
            async def call_tool(self, *_):
                raise error

        file = {
            "type": "file",
            "encoding": "base64",
            "content": "IyByZWFkbWU=",
        }
        with patch.object(sync, "github", return_value=file) as rest:
            result = await sync.mcp_read(
                InvalidMcpSession(),
                "get_file_contents",
                "demo",
                path="README.md",
                sha="a" * 40,
            )
        self.assertEqual(result, "# readme")
        rest.assert_called_once()
