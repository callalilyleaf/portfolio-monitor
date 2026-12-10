"""Verify the real MCP transport and a public file on a hosted Linux runner."""

import asyncio
import os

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
        response = await session.call_tool(
            "get_file_contents",
            {
                "owner": "callalilyleaf",
                "repo": "portfolio-monitor",
                "path": "README.md",
            },
        )
        if response.isError:
            raise RuntimeError(str(response.content)[:1400])
        assert response.content or response.structuredContent, "Empty MCP response"
        print("GitHub MCP read the monitor README.")


asyncio.run(check())
