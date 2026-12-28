#!/usr/bin/env bash
# 导入 deploy/nacos/configs.yml 到 Nacos 配置中心（启动读取 + 重启生效）
# 用法：
#   ./deploy/nacos/import.sh                 # 导入 group=aicoding（compose 容器 DNS 形态）
#   ./deploy/nacos/import.sh --local         # 导入 group=aicoding-local（宿主机 127.0.0.1 形态）
#   NACOS_GROUP=xxx ./deploy/nacos/import.sh
# Nacos 3.3.1 使用 /v3/auth/user/login + Bearer token + /v3/admin/cs/config
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
NACOS_URL="${NACOS_URL:-http://127.0.0.1:8848}"
GROUP="${NACOS_GROUP:-aicoding}"
LOCAL=0
for arg in "$@"; do
  case "$arg" in
    --local) LOCAL=1; GROUP="${NACOS_GROUP:-aicoding-local}" ;;
    --group=*) GROUP="${arg#*=}" ;;
    *) echo "未知参数: $arg" >&2; exit 2 ;;
  esac
done
USERNAME="${NACOS_USER:-nacos}"
PASSWORD="${NACOS_PASSWORD:-${NACOS_PASS:-nacos}}"
CONFIGS="$ROOT/deploy/nacos/configs.yml"

python3 - "$CONFIGS" "$NACOS_URL" "$GROUP" "$USERNAME" "$PASSWORD" "$LOCAL" <<'PY'
import sys, time, urllib.parse, urllib.request, urllib.error, re, json, textwrap
path, base, group, user, password, local = sys.argv[1:7]
local = local == "1"

def post(url, data, headers=None):
    body = urllib.parse.urlencode(data).encode()
    req = urllib.request.Request(url, data=body, headers=headers or {}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())

# Nacos 用户缓存刚启动/刚刷新时可能短暂未命中，登录做有限重试
login = None
for attempt in range(10):
    try:
        login = post(f"{base}/nacos/v3/auth/user/login", {"username": user, "password": password, "tenant": "public"})
        break
    except urllib.error.HTTPError as exc:
        if exc.code != 403 or attempt == 9:
            raise
        time.sleep(2)
assert login is not None
headers = {"Authorization": f"Bearer {login['accessToken']}", "Content-Type": "application/x-www-form-urlencoded"}
text = open(path, encoding="utf-8").read()
blocks = re.split(r'(?m)^(?=[A-Za-z0-9_.-]+\.yaml: \|)', text)

# 本地（dev-local）形态：把容器服务名端点替换为宿主机端口；其余配置（含 ${VAR:default} 占位符）完全同源。
LOCAL_REPLACEMENTS = [
    ("@postgres:5432", "@127.0.0.1:55432"),
    ("@redis:6379", "@127.0.0.1:6379"),
    ("@rabbitmq:5672", "@127.0.0.1:5672"),
    ("http://seaweedfs:8333", "http://127.0.0.1:8333"),
    ("http://storage-service:8650", "http://127.0.0.1:8650"),
    ("http://audit-service:8660", "http://127.0.0.1:8660"),
    ("http://trace-service:8600", "http://127.0.0.1:8600"),
    ("http://auth-service:8180", "http://127.0.0.1:8180"),
    ("http://ops:8090", "http://127.0.0.1:8090"),
    ("http://l1-gateway:8100", "http://127.0.0.1:8100"),
    ("http://l2-agent:8200", "http://127.0.0.1:8200"),
    ("http://l3-workflow:8300", "http://127.0.0.1:8300"),
    ("http://l4-app:8400", "http://127.0.0.1:8400"),
    ("host.docker.internal:8090", "127.0.0.1:8090"),
]

imported = 0
for block in blocks:
    m = re.match(r'^([A-Za-z0-9_.-]+\.yaml): \|\n(.*)', block, re.S)
    if not m:
        continue
    data_id, raw = m.group(1), m.group(2)
    content = textwrap.dedent(raw).strip("\n") + "\n"
    if local:
        for old, new in LOCAL_REPLACEMENTS:
            content = content.replace(old, new)
    res = post(f"{base}/nacos/v3/admin/cs/config",
               {"dataId": data_id, "groupName": group, "content": content, "type": "yaml"}, headers)
    if res.get("code") not in (0, None):
        print(f"  {data_id}: FAILED {res}", file=sys.stderr)
        sys.exit(1)
    imported += 1
    print(f"  {data_id}: ok")
# 清理已从 configs.yml 移除的废弃 dataId（避免历史死配置残留）
obsolete = ("l0.yaml", "ops.yaml", "mcp-servers.yaml")
for data_id in obsolete:
    try:
        body = urllib.parse.urlencode({
            "dataId": data_id, "groupName": group, "namespaceId": "public",
        }).encode()
        req = urllib.request.Request(
            f"{base}/nacos/v3/admin/cs/config?{body.decode()}",
            headers={"Authorization": headers["Authorization"]}, method="DELETE",
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            pass
        print(f"  removed obsolete {data_id}")
    except Exception:
        pass
print(f"imported {imported} configs -> group={group}")
PY
