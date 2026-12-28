#!/usr/bin/env bash
# 导入 deploy/nacos/configs.yml 到 Nacos 配置中心（启动读取 + 重启生效）
# Nacos 3.3.1 使用 /v3/auth/user/login + Bearer token + /v3/admin/cs/config
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NACOS_URL="${NACOS_URL:-http://127.0.0.1:8848}"
GROUP="${NACOS_GROUP:-aicoding}"
USERNAME="${NACOS_USER:-nacos}"
PASSWORD="${NACOS_PASS:-nacos}"
CONFIGS="$ROOT/deploy/nacos/configs.yml"

python3 - "$CONFIGS" "$NACOS_URL" "$GROUP" "$USERNAME" "$PASSWORD" <<'PY'
import sys, urllib.parse, urllib.request, re, json
path, base, group, user, password = sys.argv[1:6]

def post(url, data, headers=None):
    body = urllib.parse.urlencode(data).encode()
    req = urllib.request.Request(url, data=body, headers=headers or {}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())

login = post(f"{base}/nacos/v3/auth/user/login", {"username": user, "password": password, "tenant": "public"})
headers = {"Authorization": f"Bearer {login['accessToken']}", "Content-Type": "application/x-www-form-urlencoded"}
text = open(path, encoding="utf-8").read()
blocks = re.split(r'(?m)^(?=[A-Za-z0-9_.-]+\.yaml: \|)', text)
for block in blocks:
    m = re.match(r'^([A-Za-z0-9_.-]+\.yaml): \|\n(.*)', block, re.S)
    if not m:
        continue
    data_id, content = m.group(1), m.group(2)
    res = post(f"{base}/nacos/v3/admin/cs/config",
               {"dataId": data_id, "groupName": group, "content": content, "type": "yaml"}, headers)
    print(f"  {data_id}: code={res.get('code')} {res.get('message')}")
PY
