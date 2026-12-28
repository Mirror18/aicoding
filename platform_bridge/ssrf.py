"""出站 URL SSRF 防护：仅允许公网 http/https，拒绝私网/环回/链路本地/保留地址。

用于 L3 HTTP 工具步骤与 L4 网页抓取，避免服务端被诱导访问内网服务。
"""
from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

_PRIVATE_NETWORKS = (
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.0.0.0/24"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("198.18.0.0/15"),
    ipaddress.ip_network("224.0.0.0/4"),
    ipaddress.ip_network("240.0.0.0/4"),
    ipaddress.ip_network("::/128"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("ff00::/8"),
)


class SSRFBlockedError(ValueError):
    """出站 URL 被安全策略拒绝。"""


def _is_forbidden_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
        return True
    return any(ip in net for net in _PRIVATE_NETWORKS)


def validate_public_url(url: str, *, resolve_dns: bool = True) -> str:
    """校验 URL 指向公网；返回规范化 URL，否则抛 SSRFBlockedError。"""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise SSRFBlockedError(f"仅允许 http/https 协议: {parsed.scheme}")
    host = parsed.hostname
    if not host:
        raise SSRFBlockedError("URL 缺少主机名")
    lowered = host.lower()
    if lowered in ("localhost", "localhost.localdomain") or lowered.endswith(".localhost") or lowered.endswith(".local"):
        raise SSRFBlockedError(f"禁止访问本地主机: {host}")
    # 禁止用户名密码内嵌（防凭据泄漏与解析歧义）
    if parsed.username or parsed.password:
        raise SSRFBlockedError("URL 禁止内嵌凭据")
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
        if _is_forbidden_ip(ip):
            raise SSRFBlockedError(f"禁止访问私网/保留地址: {host}")
    except ValueError:
        pass
    if resolve_dns:
        try:
            infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
        except OSError as exc:
            raise SSRFBlockedError(f"DNS 解析失败: {host}") from exc
        if not infos:
            raise SSRFBlockedError(f"DNS 无解析结果: {host}")
        for info in infos:
            addr = info[4][0]
            try:
                ip = ipaddress.ip_address(addr)
            except ValueError as exc:
                raise SSRFBlockedError(f"无法识别的解析地址: {addr}") from exc
            if _is_forbidden_ip(ip):
                raise SSRFBlockedError(f"DNS 解析指向私网/保留地址: {host} -> {ip}")
    return url
