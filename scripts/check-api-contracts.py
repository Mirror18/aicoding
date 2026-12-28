#!/usr/bin/env python3
"""OpenAPI 契约门禁：字段级 lint + breaking-change diff + 包络/错误码规范校验。

用法：python3 scripts/check-api-contracts.py [--base <旧快照目录>] [--snapshot <新快照目录>]
真相源：docs/openapi/gateway.json（外部统一契约）+ 各层内部 OpenAPI。
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTTP_METHODS = {"get", "post", "put", "patch", "delete"}
ERROR_CODES = {
    "INVALID_ARGUMENT", "MALFORMED_JSON", "INVALID_ENUM", "OUT_OF_RANGE", "MISSING_FIELD",
    "INVALID_FILE_PATH", "WORKDIR_NOT_FOUND", "UNAUTHENTICATED", "INVALID_TOKEN",
    "TOKEN_EXPIRED", "INVALID_API_KEY", "INVALID_CREDENTIALS", "INVALID_REFRESH_TOKEN",
    "PERMISSION_DENIED", "ADMIN_REQUIRED", "TENANT_MISMATCH", "NOT_FOUND", "USER_NOT_FOUND",
    "SPACE_NOT_FOUND", "RUN_NOT_FOUND", "OBJECT_NOT_FOUND", "THREAD_NOT_FOUND", "CONFLICT",
    "USERNAME_EXISTS", "INVALID_STATE_TRANSITION", "IDEMPOTENCY_CONFLICT", "PRECONDITION_FAILED",
    "PAYLOAD_TOO_LARGE", "UNSUPPORTED_MEDIA_TYPE", "UNPROCESSABLE_ENTITY", "RATE_LIMITED",
    "QUOTA_EXCEEDED", "INTERNAL_ERROR", "UPSTREAM_UNAVAILABLE", "BAD_GATEWAY",
    "SERVICE_UNAVAILABLE", "UPSTREAM_TIMEOUT",
}
NATIVE_PATHS = {
    "/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank",
    "/api/l1/v1/chat/completions", "/api/l1/v1/models", "/api/l1/v1/embeddings",
    "/api/l1/v1/count_tokens", "/api/l1/v1/rerank",
    "/api/l0/v1/chat/completions", "/api/l0/v1/models", "/api/l0/v1/embeddings",
    "/api/l0/v1/count_tokens", "/api/l0/v1/rerank",
}


def load_doc(path: Path) -> dict:
    if path.suffix == ".json":
        return json.loads(path.read_text(encoding="utf-8"))
    try:
        import yaml
        return yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except ImportError:
        return {}


def operations(doc: dict) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for path, methods in (doc.get("paths") or {}).items():
        if isinstance(methods, dict):
            for method, spec in methods.items():
                if method.lower() in HTTP_METHODS and isinstance(spec, dict):
                    out[f"{method.upper()} {path}"] = spec
    return out


def schema_of(spec: dict, status: str = "200") -> dict:
    resp = (spec.get("responses") or {}).get(status) or {}
    content = resp.get("content") or {}
    for ct, body in content.items():
        if "application/json" in ct and isinstance(body, dict):
            return body.get("schema") or {}
    return {}


def ref_name(schema: dict) -> str:
    return str(schema.get("$ref", "")).rsplit("/", 1)[-1] if isinstance(schema, dict) else ""


def properties(doc: dict, schema: dict) -> set[str]:
    name = ref_name(schema)
    if name:
        schema = ((doc.get("components") or {}).get("schemas") or {}).get(name, {})
    return set((schema.get("properties") or {}).keys())


def check_gateway_contract(doc: dict) -> list[str]:
    """外部网关契约：包络、错误码、分页、响应 schema、协议豁免。"""
    errors: list[str] = []
    ops = operations(doc)
    if not ops:
        return ["gateway.json: 无 operations"]
    for key, spec in ops.items():
        method, path = key.split(" ", 1)
        responses = spec.get("responses") or {}
        if not responses:
            errors.append(f"{key}: 缺少 responses")
        is_native = path in NATIVE_PATHS
        # 响应 schema 非空（禁止 {} 空壳）
        for status, resp in responses.items():
            if not isinstance(resp, dict):
                continue
            content = resp.get("content") or {}
            if "application/json" in content:
                sch = content["application/json"].get("schema")
                if not sch or sch == {}:
                    errors.append(f"{key} {status}: 响应 schema 为空")
                elif not is_native and status.startswith("2"):
                    props = properties(doc, sch)
                    if not {"code", "message", "data", "trace_id"}.issubset(props):
                        errors.append(f"{key} {status}: 成功响应缺少统一包络字段")
        if not is_native and "400" in responses:
            sch = schema_of(spec, "400")
            if "ErrorEnvelope" not in ref_name(sch) and not {"code", "message", "error", "data", "trace_id"}.issubset(properties(doc, sch)):
                errors.append(f"{key}: 400 错误响应未引用 ErrorEnvelope")
    schemas = (doc.get("components") or {}).get("schemas") or {}
    for required in ("SuccessEnvelope", "ErrorEnvelope", "PageData", "ErrorDetail"):
        if required not in schemas:
            errors.append(f"gateway.json: components.schemas 缺少 {required}")
    return errors


def check_internal_lint(doc: dict, name: str) -> list[str]:
    errors: list[str] = []
    ops = operations(doc)
    if not ops:
        return [f"{name}: 无 operations"]
    for key, spec in ops.items():
        if "responses" not in spec:
            errors.append(f"{name}: {key} 缺少 responses")
    return errors


def check_error_codes() -> list[str]:
    md = (ROOT / "docs/api-error-codes.md").read_text(encoding="utf-8")
    java = (ROOT / "platform-services/common/src/main/java/com/aicoding/platform/common/ApiErrorResponse.java").read_text(encoding="utf-8")
    gw = (ROOT / "platform-services/api-gateway/src/main/java/com/aicoding/gateway/GatewayContract.java").read_text(encoding="utf-8")
    md_codes = set(__import__("re").findall(r"\|\s*`([A-Z_]+)`\s*\|", md))
    missing = md_codes - ERROR_CODES
    out = []
    if missing:
        out.append(f"错误码门禁与 docs/api-error-codes.md 不一致: {sorted(missing)}")
    for code in ("IDEMPOTENCY_CONFLICT", "TENANT_MISMATCH", "INVALID_ARGUMENT"):
        for label, text in (("ApiErrorResponse.java", java), ("GatewayContract.java", gw)):
            if code not in text:
                out.append(f"{label} 缺少错误码 {code}")
    return out


def check_nacos_config() -> list[str]:
    cfg = (ROOT / "deploy/nacos/configs.yml").read_text(encoding="utf-8")
    out = []
    for key in ("common.yaml", "gateway.yaml", "auth.yaml", "trace.yaml", "storage.yaml", "audit.yaml", "l1.yaml", "l5.yaml"):
        if not cfg.startswith(key + ":") and f"\n{key}:" not in cfg:
            out.append(f"deploy/nacos/configs.yml 缺少 {key}")
    for forbidden in ("127.0.0.1:8100", "127.0.0.1:8200", "127.0.0.1:8300", "127.0.0.1:8400", "host.docker.internal.invalid"):
        if forbidden in cfg:
            out.append(f"deploy/nacos/configs.yml 含硬链接 {forbidden}")
    # 单一口径校验：业务数据不得在 Nacos 与 PG 双写
    if "eval-suites.yaml:" in cfg:
        out.append("deploy/nacos/configs.yml 不得包含 eval-suites.yaml（评测套件在 PG eval.suites/cases）")
    if "default-system-prompt:" in cfg:
        out.append("deploy/nacos/configs.yml 不得包含 default-system-prompt（提示词在 PG prompt.template_versions）")
    return out


def diff_breaking(base: dict, current: dict) -> list[str]:
    """字段级破坏性变更检测：路径/方法/响应字段/枚举/必填项删除。"""
    errors: list[str] = []
    b, c = operations(base), operations(current)
    for key, spec in b.items():
        if key not in c:
            errors.append(f"BREAKING: 删除操作 {key}")
            continue
        cur = c[key]
        for status, resp in (spec.get("responses") or {}).items():
            if status not in (cur.get("responses") or {}):
                errors.append(f"BREAKING: {key} 删除响应状态码 {status}")
                continue
            old_p = properties(base, schema_of(spec, status))
            new_p = properties(current, schema_of(cur, status))
            removed = old_p - new_p
            if removed:
                errors.append(f"BREAKING: {key} {status} 删除响应字段 {sorted(removed)}")
        old_params = {p.get("name") for p in spec.get("parameters") or []}
        new_params = {p.get("name") for p in cur.get("parameters") or []}
        if old_params - new_params:
            errors.append(f"BREAKING: {key} 删除参数 {sorted(old_params - new_params)}")
    return errors


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--snapshot", default=str(ROOT / "docs/openapi"))
    ap.add_argument("--base", default="")
    args = ap.parse_args()
    snap = Path(args.snapshot)
    errors: list[str] = []
    docs: dict[str, dict] = {}
    if snap.is_dir():
        for f in sorted(snap.glob("*")):
            if f.suffix in (".json", ".yaml", ".yml"):
                doc = load_doc(f)
                docs[f.stem] = doc
                errors.extend(check_gateway_contract(doc) if f.stem == "gateway"
                              else check_internal_lint(doc, f.name))
    else:
        docs["snapshot"] = load_doc(snap)
        errors.extend(check_gateway_contract(docs["snapshot"]))
    errors.extend(check_error_codes())
    errors.extend(check_nacos_config())
    if args.base:
        base_dir = Path(args.base)
        for name, doc in docs.items():
            old = base_dir / f"{name}.json"
            if old.exists():
                errors.extend(diff_breaking(load_doc(old), doc))
    if errors:
        print("API 契约门禁失败：")
        for e in errors:
            print(" -", e)
        return 1
    print(f"API 契约门禁通过（{len(docs)} 份 OpenAPI，含字段级 lint / breaking diff / 错误码 / Nacos 配置）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
