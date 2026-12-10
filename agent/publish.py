"""Publish a staged, validated snapshot and verify delivery before confirming it."""

import base64
import json
import os
import time
from pathlib import Path
from urllib.error import HTTPError
from jsonschema import validate
from sync import internal, request, event, SCHEMA


def publish():
    pending = internal("state")["pending"]
    if not pending:
        return
    validate(pending, SCHEMA)
    event("Publishing projects")
    token = os.environ["PUBLISH_TOKEN"]
    url = "https://api.github.com/repos/callalilyleaf/WDD131/contents/portfolio/data/projects.json"
    try:
        old = request(url + "?ref=main", token)
    except HTTPError as exc:
        if exc.code != 404:
            raise
        old = None
    previous = json.loads(base64.b64decode(old["content"])) if old else None
    if previous != pending:
        state = internal("state")["published"]
        if previous and previous.get("snapshotId") != (state or {}).get("snapshotId"):
            raise RuntimeError("Portfolio file changed independently")
        body = {
            "branch": "main",
            "message": "Portfolio monitor snapshot " + pending["snapshotId"],
            "content": base64.b64encode(
                json.dumps(pending, indent=2).encode()
            ).decode(),
        }
        if old:
            body["sha"] = old["sha"]
        request(url, token, body, "PUT")
    event("Checking live portfolio")
    for attempt in range(24):
        try:
            internal("verify", {"snapshotId": pending["snapshotId"]})
            return
        except HTTPError as exc:
            if exc.code not in (409, 503):
                raise
        internal("beat", {})
        time.sleep(15)
    raise TimeoutError("Pages deployment pending")


if __name__ == "__main__":
    publish()
    internal("end", {"status": Path("outcome.txt").read_text().strip()})
