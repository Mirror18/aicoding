"""共享 Trace 事件写入器：JSONL（离线/单测兜底）或直写 PG traces.spans（db 模式）。

- `AICODING_TRACE_BACKEND=file|db`，默认 `file` 兼容离线/单测；
- compose 总控设为 `db`：各层本来已连 PG，直接批量 INSERT，不再写 JSONL 双写；
- `AICODING_TRACE_DB_URL` 默认 `postgresql://aicoding:aicoding@postgres:5432/aicoding`；
- 写入失败只告警（包含 event=degrade 结构化日志），不中断业务请求。
"""
from __future__ import annotations

import json
import logging
from platform_bridge import nacos_config
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

VALID_KINDS = frozenset(
    {"llm", "tool", "agent_run", "workflow_step", "workflow_run", "approval", "eval", "app_task"}
)
_WRITE_LOCK = threading.Lock()


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def new_trace_id() -> str:
    return f"tr_{uuid.uuid4().hex[:16]}"


def new_span_id() -> str:
    return f"sp_{uuid.uuid4().hex[:16]}"


def backend() -> str:
    return nacos_config.get("aicoding.trace-backend", os.environ.get("AICODING_TRACE_BACKEND", "file")).lower()


def db_url() -> str:
    return nacos_config.get(
        "aicoding.trace-db-url",
        os.environ.get("AICODING_TRACE_DB_URL", "postgresql://aicoding:aicoding@postgres:5432/aicoding"),
    )


def _to_ts(value: Any) -> Any:
    if value is None:
        return datetime.now(timezone.utc)
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return datetime.now(timezone.utc)


_LAYER_SERVICE = {
    "L0": "l0-inference",
    "L1": "l1-gateway",
    "L2": "l2-agent",
    "L3": "l3-workflow",
    "L4": "l4-app",
    "L5": "l5-eval",
    "PLATFORM": "platform",
}

_BASE_FIELDS = {
    "ts", "trace_id", "span_id", "parent_id", "layer", "service", "kind", "name",
    "status", "attrs", "latency_ms", "duration_ms",
}


def _event_service(event: dict[str, Any]) -> str:
    explicit = event.get("service")
    if explicit:
        return str(explicit)
    return _LAYER_SERVICE.get(str(event.get("layer") or "").upper(), "unknown")


def _event_attrs(event: dict[str, Any]) -> dict[str, str]:
    raw = event.get("attrs")
    attrs: dict[str, Any] = dict(raw) if isinstance(raw, dict) else ({"value": raw} if raw else {})
    for key, value in event.items():
        if key in _BASE_FIELDS or value is None:
            continue
        attrs[key] = value
    out: dict[str, str] = {}
    for key, value in attrs.items():
        if value is None:
            continue
        if isinstance(value, str):
            out[str(key)] = value
        elif isinstance(value, (dict, list)):
            out[str(key)] = json.dumps(value, ensure_ascii=False)
        else:
            out[str(key)] = str(value)
    return out


def write_event(event: dict[str, Any], *, trace_dir: str | Path | None = None) -> dict[str, Any]:
    """写一条 Trace 事件：db 模式写 PG traces.spans/span_attributes；失败告警并回退 JSONL。"""
    if backend() == "db":
        try:
            _write_db(event)
            return event
        except Exception as exc:  # noqa: BLE001 - 不中断业务
            logger.warning(
                "event=degrade component=trace_db reason=insert_failed fallback=jsonl trace_id=%s error=%s",
                event.get("trace_id"), exc,
            )
            _write_file(event, trace_dir)
            return event
    _write_file(event, trace_dir)
    return event


def _write_file(event: dict[str, Any], trace_dir: str | Path | None = None) -> None:
    raw = trace_dir or os.environ.get("AICODING_TRACE_DIR", "./traces")
    path = Path(raw)
    target = path if path.suffix == ".jsonl" else path / "trace.jsonl"
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        with _WRITE_LOCK:
            with open(target, "a", encoding="utf-8") as fh:
                fh.write(json.dumps(event, ensure_ascii=False, default=str) + "\n")
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=trace_file reason=write_failed fallback=none error=%s", exc)


def _span_params(event: dict[str, Any]) -> tuple:
    trace_id = str(event.get("trace_id") or new_trace_id())
    span_id = str(event.get("span_id") or new_span_id())
    parent_id = event.get("parent_id")
    layer = str(event.get("layer") or "L1")
    service = _event_service(event)
    kind = str(event.get("kind") or "llm")
    name = str(event.get("name") or "unknown")
    status = str(event.get("status") or "ok")
    ts = _to_ts(event.get("ts"))
    duration = event.get("duration_ms")
    if duration is None:
        duration = event.get("latency_ms")
    try:
        duration = float(duration) if duration is not None else None
    except (TypeError, ValueError):
        duration = None
    return trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration


def _write_db(event: dict[str, Any]) -> None:
    """写 PG：traces.spans + traces.span_attributes（与 Flyway 当前关系表一致）。"""
    trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration = _span_params(event)
    attrs = _event_attrs(event)
    sql_span = (
        "INSERT INTO traces.spans(trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration_ms) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (trace_id, span_id) DO NOTHING"
    )
    sql_attr = (
        "INSERT INTO traces.span_attributes(trace_id, span_id, attr_key, attr_value) "
        "VALUES (%s, %s, %s, %s) ON CONFLICT (trace_id, span_id, attr_key) "
        "DO UPDATE SET attr_value = EXCLUDED.attr_value"
    )
    try:
        import psycopg
    except ImportError:
        # 开发期宿主 venv 未装 psycopg 时，走本机 docker postgres 的 psql（仅支持本地开发库）
        import subprocess
        from urllib.parse import urlparse
        parsed = urlparse(db_url())
        db_name = parsed.path.lstrip("/") or "aicoding"
        db_user = parsed.username or "aicoding"
        def lit(v):
            if v is None:
                return "NULL"
            if isinstance(v, (int, float)):
                return str(v)
            return "'" + str(v).replace("'", "''") + "'"
        stmts = [
            "INSERT INTO traces.spans(trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration_ms) "
            f"VALUES ({lit(trace_id)}, {lit(span_id)}, {lit(parent_id)}, {lit(layer)}, {lit(service)}, {lit(kind)}, "
            f"{lit(name)}, {lit(status)}, {lit(ts.isoformat())}, {lit(duration)}) ON CONFLICT (trace_id, span_id) DO NOTHING;"
        ]
        for key, value in attrs.items():
            stmts.append(
                "INSERT INTO traces.span_attributes(trace_id, span_id, attr_key, attr_value) "
                f"VALUES ({lit(trace_id)}, {lit(span_id)}, {lit(key)}, {lit(value)}) "
                "ON CONFLICT (trace_id, span_id, attr_key) DO UPDATE SET attr_value = EXCLUDED.attr_value;"
            )
        subprocess.run(
            ["docker", "exec", "-i", "aicoding-postgres", "psql", "-v", "ON_ERROR_STOP=1",
             "-U", db_user, "-d", db_name],
            input="\n".join(stmts).encode("utf-8"),
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )
        return

    with psycopg.connect(db_url(), autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute(sql_span, (trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration))
            for key, value in attrs.items():
                cur.execute(sql_attr, (trace_id, span_id, key, value))
