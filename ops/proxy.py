#!/usr/bin/env python3
"""根目录轻量运维代理入口（:8090）：实现拆分在 ops/logs.py、ops/status.py、ops/http_server.py。"""

from __future__ import annotations

import sys

from http_server import main

if __name__ == "__main__":
    sys.exit(main())
