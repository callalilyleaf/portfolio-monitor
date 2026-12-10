"""Verify the real MCP transport and a public file on a hosted Linux runner."""

import asyncio
import os
from sync import mcp_read, github

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def check():
    server = StdioServerParameters(
        command="docker",
        args=[
            "run",
            "--rm",
            "-i",
            "-e",
            "GITHUB_PERSONAL_ACCESS_TOKEN",
            "-e",
            "GITHUB_READ_ONLY=1",
            "ghcr.io/github/github-mcp-server:v2.3.0",
            "stdio",
            "--tools",
            "get_file_contents,get_commit",
        ],
        env={"GITHUB_PERSONAL_ACCESS_TOKEN": os.environ["MCP_TOKEN"]},
    )
    async with stdio_client(server) as streams, ClientSession(*streams) as session:
        await session.initialize()
        for repo in ["WDD131", "portfolio-monitor"]:
            head = github("repos/callalilyleaf/" + repo + "/commits/main")["sha"]
            contents = await mcp_read(
                session, "get_file_contents", repo, path="README.md", sha=head
            )
            assert len(contents.strip()) > 10, "Missing README"
            commit = await mcp_read(
                session, "get_commit", repo, sha=head, detail="full_patch"
            )
            assert head in commit, "Commit evidence missing"
            print("Verified README and change evidence for " + repo)


asyncio.run(check())
