"""Verify pooled provider HTTP clients reuse connections in lifespan and honor test mocks."""

from __future__ import annotations

import httpx
import pytest

from server.app.inference import http_pool


@pytest.mark.asyncio
async def test_lifespan_pool_reuses_client_and_closes_on_exit() -> None:
    async with http_pool.lifespan_pool():
        async with http_pool.provider_client(60) as first:
            async with http_pool.provider_client(60) as second:
                assert first is second
                assert not first.is_closed
        async with http_pool.provider_client(180) as other:
            assert other is not first
    assert first.is_closed
    assert other.is_closed


@pytest.mark.asyncio
async def test_provider_client_falls_back_outside_lifespan_or_when_monkeypatched(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async with http_pool.provider_client(60) as standalone:
        assert not standalone.is_closed
    assert standalone.is_closed

    created: list[float] = []

    class FakeClient:
        def __init__(self, *, timeout: float) -> None:
            created.append(timeout)

        async def __aenter__(self) -> FakeClient:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

    async with http_pool.lifespan_pool():
        monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
        async with http_pool.provider_client(42) as fake:
            assert isinstance(fake, FakeClient)
    assert created == [42]
