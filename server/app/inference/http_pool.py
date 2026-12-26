"""Lifespan-owned HTTP connection pooling for upstream AI providers."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx

_ORIGINAL_ASYNC_CLIENT = httpx.AsyncClient
_LIMITS = httpx.Limits(
    max_connections=64,
    max_keepalive_connections=32,
    keepalive_expiry=60.0,
)
_active_loop: asyncio.AbstractEventLoop | None = None
_clients: dict[float, httpx.AsyncClient] = {}


@asynccontextmanager
async def lifespan_pool() -> AsyncIterator[None]:
    """Enable pooled keep-alive provider clients for the lifetime of the server loop."""
    global _active_loop
    loop = asyncio.get_running_loop()
    previous_loop = _active_loop
    previous_clients = dict(_clients)
    _active_loop = loop
    _clients.clear()
    try:
        yield
    finally:
        closing = list(_clients.values())
        _clients.clear()
        _active_loop = previous_loop
        _clients.update(previous_clients)
        for client in closing:
            await client.aclose()


@asynccontextmanager
async def provider_client(timeout: float) -> AsyncIterator[httpx.AsyncClient]:
    """Yield a warm pooled client when running under server lifespan; otherwise fall back."""
    if httpx.AsyncClient is _ORIGINAL_ASYNC_CLIENT:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop is not None and loop is _active_loop:
            client = _clients.get(timeout)
            if client is None or client.is_closed:
                client = httpx.AsyncClient(timeout=timeout, limits=_LIMITS)
                _clients[timeout] = client
            yield client
            return
    async with httpx.AsyncClient(timeout=timeout) as client:
        yield client
