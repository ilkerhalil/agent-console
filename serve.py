#!/usr/bin/env python3
"""Serve the console static files (no build step, stdlib only)."""

from __future__ import annotations

import argparse
import functools
import http.server
import os
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description="Agent Console static server")
    parser.add_argument("--port", type=int, default=int(os.environ.get("CONSOLE_PORT", "8400")))
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
    print(f"agent-console on http://{args.host}:{args.port}")
    http.server.ThreadingHTTPServer((args.host, args.port), handler).serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
