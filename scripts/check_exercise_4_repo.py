#!/usr/bin/env python3
"""Check an Exercise 4 branch. Does not deploy, call Aitta, or call FastAPI."""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AGENT_FILE = ROOT / "services" / "agent" / "api" / "routers" / "agent.py"
MCP_FILE = ROOT / "services" / "mcp" / "predict_quality.py"
TRIALS = ROOT / "trials.md"
DEPLOYMENT = ROOT / "services" / "web" / "deployment.txt"
HEADINGS = ("Notes", "Estimate", "Both", "Model alone")
FIELDS = ("Prompt", "Trace", "Answer", "What this mode changed")


def fail(message: str) -> None:
    print(message, file=sys.stderr)
    raise SystemExit(1)


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def check_branch() -> None:
    ref = os.environ.get("GITHUB_REF", "")
    if not ref:
        return
    if not re.fullmatch(r"refs/heads/exercise-4-.+", ref):
        fail("Push the exercise-4-<id> branch. Do not push main.")


def check_agent() -> None:
    if not AGENT_FILE.is_file():
        fail("Missing services/agent/api/routers/agent.py")
    text = read_text(AGENT_FILE)
    if not re.search(r'"notes":\s*\(\s*"search_notes"\s*,?\s*\)', text):
        fail('MODES["notes"] should offer search_notes.')
    if not re.search(r'"estimate":\s*\(\s*"predict_quality"\s*,?\s*\)', text):
        fail('MODES["estimate"] should offer predict_quality.')
    both = re.search(r'"both":\s*\(([^)]*)\)', text)
    if both is None or "search_notes" not in both.group(1) or "predict_quality" not in both.group(1):
        fail('MODES["both"] should offer search_notes and predict_quality.')
    if not re.search(r'"model-alone":\s*\(\s*\)', text):
        fail('MODES["model-alone"] should offer no tools.')
    if not re.search(r'messages\.append\(\s*\{[\s\S]{0,240}?"role":\s*"tool"', text):
        fail(
            "run_turn records the tool result and does not send it back. "
            "Append a tool message before the next model call."
        )
    scope = re.search(r'SCOPE_RULE\s*=\s*"""(.*?)"""', text, flags=re.DOTALL)
    if scope is None or len(scope.group(1).strip()) < 40:
        fail(
            "Write the scope rule in SCOPE_RULE. "
            "The assistant stays on the wine notes and the quality estimate, and declines anything else."
        )


def check_tool() -> None:
    if not MCP_FILE.is_file():
        fail("Missing services/mcp/predict_quality.py")
    text = read_text(MCP_FILE)
    if "NotImplementedError" in text:
        fail(
            "call_quality_service still raises NotImplementedError. "
            "POST the measurements to the FastAPI service and return the quality number."
        )
    if re.search(r'"properties"\s*:\s*\{\s*\}', text):
        fail("INPUT_SCHEMA has no properties. Add the eleven measurements from contract.json.")
    contract = json.loads(read_text(ROOT / "services" / "fastapi" / "contract.json"))
    missing = [name for name in contract["columns"] if name not in text]
    if missing:
        fail("INPUT_SCHEMA is missing: " + ", ".join(missing))


def section_body(text: str, heading: str) -> str:
    pattern = rf"^## {re.escape(heading)}\s*$"
    match = re.search(pattern, text, flags=re.MULTILINE)
    if not match:
        fail(f"trials.md is missing the heading '## {heading}'")
    rest = text[match.end() :]
    nxt = re.search(r"^## ", rest, flags=re.MULTILINE)
    return rest[: nxt.start()] if nxt else rest


def field_body(section: str, field: str, heading: str) -> str:
    labels = "|".join(re.escape(name) for name in FIELDS)
    match = re.search(rf"^{re.escape(field)}:\s*$", section, flags=re.MULTILINE)
    if not match:
        fail(f"trials.md section {heading} is missing '{field}:'")
    rest = section[match.end() :]
    nxt = re.search(rf"^(?:{labels}):\s*$", rest, flags=re.MULTILINE)
    body = rest[: nxt.start()] if nxt else rest
    return body.strip()


def check_trials() -> None:
    if not TRIALS.is_file():
        fail("Missing trials.md")
    text = read_text(TRIALS)
    for heading in HEADINGS:
        section = section_body(text, heading)
        for field in FIELDS:
            if not field_body(section, field, heading):
                fail(f"trials.md section {heading} has an empty {field}")


def check_deployment() -> None:
    if not DEPLOYMENT.is_file():
        fail("Missing services/web/deployment.txt")
    lines = []
    for raw in read_text(DEPLOYMENT).splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        lines.append(line)
    if len(lines) != 1:
        fail("deployment.txt needs one line: web https://host")
    parts = lines[0].split()
    if len(parts) != 2 or parts[0] != "web":
        fail("deployment.txt needs one line: web https://host")
    url, host = parts[1], parts[1].removeprefix("https://")
    if not url.startswith("https://") or not host or "/" in host:
        fail("the deployment.txt URL is https with no path")


def main() -> None:
    check_branch()
    check_agent()
    check_tool()
    check_trials()
    check_deployment()
    print("Exercise 4 branch checks passed.")


if __name__ == "__main__":
    main()
