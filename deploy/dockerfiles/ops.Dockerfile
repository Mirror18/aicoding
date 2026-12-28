# ops 运维代理容器：python 标准库 + docker CLI（只读 docker.sock）+ curl/bash
FROM docker:27-cli
RUN apk add --no-cache python3 bash curl
WORKDIR /workspace
EXPOSE 8090
CMD ["python3", "ops/proxy.py"]
