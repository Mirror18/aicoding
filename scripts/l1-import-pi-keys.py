#!/usr/bin/env python3
"""从 Pi agent 凭据导入 LLM API Keys 到 L1 模型网关渠道。

来源（Pi 的本地配置，不经 Pi 本身）：
  ~/.pi/agent/auth.json          → deepseek / xiaomi / moonshotai-cn
  ~/.pi/agent/secrets/chinacpa.key → chinacpa 聚合网关（SSH 隧道）

用法：
  python3 scripts/l1-import-pi-keys.py            # 导入/更新渠道
  L1_ADMIN_TOKEN=xxx python3 scripts/l1-import-pi-keys.py

注意：
  - api_key 明文写入 l1.backends（与 Pi 本地存储等价；生产环境建议改用
    api_key_env 引用环境变量，见 L1 gateway/config.py resolved_api_key）。
  - chinacpa 走宿主 SSH 隧道，容器经 ops/tcp-forward.py (0.0.0.0:18319)
    访问宿主 127.0.0.1:18318。
  - opencode-go（Anthropic 协议）需 x-opencode-session/client 头（经
    L1 backends.extra_headers 落库）；litellm-paid 走宿主 SSH 隧道
    （ops/tcp-forward.py 0.0.0.0:14000 → 127.0.0.1:4000）。
"""
from __future__ import annotations

import json
import os
import pathlib
import urllib.error
import urllib.request

L1 = os.environ.get("L1_BASE", "http://127.0.0.1:8100")
TOKEN = os.environ.get("L1_ADMIN_TOKEN", "local-l1-admin-token")
PI_DIR = pathlib.Path(os.environ.get("PI_AGENT_DIR", pathlib.Path.home() / ".pi/agent"))
HDR = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}


def api(method: str, path: str, body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{L1}{path}", data=data, headers=HDR, method=method)
    return json.loads(urllib.request.urlopen(req, timeout=15).read())


def upsert(name: str, body: dict) -> None:
    try:
        api("POST", "/admin/backends", body)
        print(f"{name}: created")
    except urllib.error.HTTPError as e:
        if e.code == 409:
            api("PATCH", f"/admin/backends/{name}", {k: v for k, v in body.items() if k != "name"})
            print(f"{name}: patched")
        else:
            raise


def main() -> None:
    auth = json.loads((PI_DIR / "auth.json").read_text())
    chinacpa_key = (PI_DIR / "secrets/chinacpa.key").read_text().strip()

    upsert("deepseek", {
        "name": "deepseek", "type": "deepseek",
        "base_url": "https://api.deepseek.com/v1",
        "api_key": auth["deepseek"]["key"], "api_key_env": "",
        "models": ["deepseek-flash", "deepseek-v4-pro", "deepseek-chat", "deepseek-reasoner"],
        "model_map": {"deepseek-chat": "deepseek-flash", "deepseek-reasoner": "deepseek-v4-pro"},
        "priority": 20, "price_input_per_1m_usd": 0.27, "price_output_per_1m_usd": 1.10,
        "enabled": True,
    })
    upsert("xiaomi-mimo", {
        "name": "xiaomi-mimo", "type": "openai_compat",
        "base_url": "https://api.xiaomimimo.com/v1",
        "api_key": auth["xiaomi"]["key"], "api_key_env": "",
        "models": ["mimo-v2.6-flash", "mimo-v2.6-pro", "mimo-v2.6-pro-ultraspeed"],
        "priority": 30, "price_input_per_1m_usd": 0.14, "price_output_per_1m_usd": 0.28,
        "enabled": True,
    })
    upsert("moonshot-kimi", {
        "name": "moonshot-kimi", "type": "openai_compat",
        "base_url": "https://api.moonshot.cn/v1",
        "api_key": auth["moonshotai-cn"]["key"], "api_key_env": "",
        "models": ["kimi-k3", "kimi-k2.6", "kimi-k2.7-code", "kimi-k3.1-pro"],
        "priority": 30, "price_input_per_1m_usd": 0.97, "price_output_per_1m_usd": 4.03,
        "enabled": True,
    })
    upsert("chinacpa", {
        "name": "chinacpa", "type": "openai_compat",
        "base_url": os.environ.get("CHINACPA_BASE", "http://172.25.0.1:18319/v1"),
        "api_key": chinacpa_key, "api_key_env": "",
        "models": [
            "doubao:glm-5.3", "doubao:glm-5.3-flash", "doubao:deepseek-v4-pro",
            "doubao:deepseek-v4.1-flash", "doubao:kimi-k3", "doubao:kimi-k3.1-pro",
            "doubao:qwen-3.8-max", "doubao:qwen-3.8-flash", "doubao:minimax-m4",
            "doubao:doubao-auto", "doubao:doubao-expert", "doubao:doubao-fast",
            "workbuddy:glm-5.3-flash", "workbuddy:deepseek-v4.1-flash", "workbuddy:minimax-m4",
        ],
        "priority": 40,
        # 上游凭据需网页滑块验证时置 false；恢复后置 true
        "enabled": os.environ.get("CHINACPA_ENABLED", "false").lower() == "true",
    })
    upsert("opencode-go", {
        "name": "opencode-go", "type": "anthropic",
        "base_url": "https://opencode.ai/inference/go/anthropic",
        "api_key": auth["opencode-go"]["key"], "api_key_env": "",
        "models": ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"],
        "priority": 35,
        # opencode 网关要求会话/客户端归属头（pi 同款）
        "extra_headers": {
            "x-opencode-session": "aicoding-l1",
            "x-opencode-client": "pi",
            "User-Agent": "pi/1.12.0",
        },
        "enabled": True,
    })
    upsert("litellm-paid", {
        "name": "litellm-paid", "type": "openai_compat",
        "base_url": os.environ.get("LITELLM_BASE", "http://172.25.0.1:14000/v1"),
        "api_key": "sk-local", "api_key_env": "",
        "models": ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-pro-preview"],
        "priority": 25,
        "enabled": True,
    })
    for dead in ("anthropic", "gemini", "openai"):
        try:
            api("PATCH", f"/admin/backends/{dead}", {"enabled": False})
            print(f"{dead}: disabled (no key)")
        except Exception as e:
            print(f"{dead}: skip ({e})")
    print("done")


if __name__ == "__main__":
    main()
