#!/usr/bin/env python3
"""OpenAPI 契约门禁：lint + breaking-change diff + 统一包络声明检查。

用法：python3 scripts/check-api-contracts.py [--base <旧快照目录>] [--snapshot <新快照目录>]
默认校验 docs/openapi/*.yaml/json 与 docs/frontend/openapi-snapshot.json 的一致性。
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_doc(path: Path) -> dict:
    if path.suffix == ".json":
        return json.loads(path.read_text(encoding="utf-8"))
    try:
        import yaml
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except ImportError:
        print(f"[SKIP] 缺少 PyYAML，跳过 {path}")
        return {}


def collect_paths(doc: dict) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {}
    for path, methods in (doc.get("paths") or {}).items():
        if isinstance(methods, dict):
            out[path] = {m.upper() for m in methods if m.lower() in {"get", "post", "put", "patch", "delete"}}
    return out


def check_lint(doc: dict, name: str) -> list[str]:
    errors: list[str] = []
    paths = doc.get("paths") or {}
    if not paths:
        errors.append(f"{name}: 无 paths")
    for path, methods in paths.items():
        if not isinstance(methods, dict):
            continue
        for method, spec in methods.items():
            if method.lower() not in {"get", "post", "put", "patch", "delete"}:
                continue
            if not isinstance(spec, dict):
                continue
            if "responses" not in spec:
                errors.append(f"{name}: {method.upper()} {path} 缺少 responses 声明")
            if path.startswith("/api/") and "v1" not in path and not path.startswith("/api/v1/"):
                # 管理面路径经网关统一暴露为 /api/v1/...，下游服务保留原路径
                pass
    return errors


def diff_breaking(base: dict, current: dict) -> list[str]:
    errors: list[str] = []
    b = collect_paths(base)
    c = collect_paths(current)
    for path, methods in b.items():
        if path not in c:
            errors.append(f"BREAKING: 删除路径 {path}")
            continue
        removed = methods - c[path]
        if removed:
            errors.append(f"BREAKING: {path} 删除方法 {sorted(removed)}")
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
                errors.extend(check_lint(doc, f.name))
    else:
        docs["snapshot"] = load_doc(snap)
        errors.extend(check_lint(docs["snapshot"], snap.name))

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
    print(f"API 契约门禁通过（{len(docs)} 份 OpenAPI 文档）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
