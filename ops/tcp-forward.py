#!/usr/bin/env python3
"""轻量 TCP 转发器：把 0.0.0.0:LISTEN 转发到 127.0.0.1:TARGET（容器访问宿主本地服务用）。"""
import os, socket, threading, select, sys

LISTEN_PORT = int(os.environ.get("FWD_LISTEN", "18319"))
TARGET_HOST = os.environ.get("FWD_TARGET_HOST", "127.0.0.1")
TARGET_PORT = int(os.environ.get("FWD_TARGET_PORT", "18318"))

def pipe(a: socket.socket, b: socket.socket) -> None:
    try:
        while True:
            r, _, _ = select.select([a, b], [], [], 30)
            if not r:
                break
            for sock in r:
                data = sock.recv(65536)
                if not data:
                    return
                (b if sock is a else a).sendall(data)
    finally:
        a.close(); b.close()

def handle(client: socket.socket) -> None:
    try:
        upstream = socket.create_connection((TARGET_HOST, TARGET_PORT), timeout=10)
        threading.Thread(target=pipe, args=(client, upstream), daemon=True).start()
        pipe(client, upstream)
    except Exception:
        client.close()

def main() -> None:
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", LISTEN_PORT))
    srv.listen(64)
    print(f"tcp-forward 0.0.0.0:{LISTEN_PORT} -> {TARGET_HOST}:{TARGET_PORT}", flush=True)
    while True:
        client, _ = srv.accept()
        threading.Thread(target=handle, args=(client,), daemon=True).start()

if __name__ == "__main__":
    main()
