import pytest

from unittest.mock import MagicMock, patch

from api.observability import (
    observe,
    trace_settings,
    tracing_enabled,
)


@pytest.fixture
def trace_env(monkeypatch):
    values = {
        "LANGSMITH_API_KEY": "synthetic-key",
        "LANGSMITH_ENDPOINT": "https://example.invalid",
        "LANGSMITH_AGENT_ID": "synthetic-agent",
        "LANGSMITH_AGENT_ENVIRONMENT": "local",
        "LANGSMITH_TRACING": "true",
    }

    for name, value in values.items():
        monkeypatch.setenv(name, value)

    for name in (
        "LANGSMITH_PROJECT",
        "LANGCHAIN_PROJECT",
        "LANGCHAIN_SESSION",
    ):
        monkeypatch.delenv(name, raising=False)


def test_tracing_disabled_by_default(monkeypatch):
    monkeypatch.delenv(
        "LANGSMITH_TRACING",
        raising=False,
    )
    assert tracing_enabled() is False


def test_trace_settings(trace_env):
    assert trace_settings() == {
        "agent_id": "synthetic-agent",
        "environment": "local",
    }


def test_missing_key_rejected(monkeypatch, trace_env):
    monkeypatch.delenv("LANGSMITH_API_KEY")

    with pytest.raises(ValueError, match="Missing"):
        trace_settings()


def test_destination_conflict(monkeypatch, trace_env):
    monkeypatch.setenv("LANGSMITH_PROJECT", "conflict")

    with pytest.raises(ValueError, match="Conflicting"):
        trace_settings()


def test_no_external_trace_without_permission(trace_env):
    with patch("langsmith.Client") as client:
        with observe(
            chapter="02",
            component="lcel",
            mode="MOCK",
            allow_external=False,
        ):
            pass

        client.assert_not_called()


def test_disabled_trace_no_client(monkeypatch, trace_env):
    monkeypatch.setenv("LANGSMITH_TRACING", "false")

    with patch("langsmith.Client") as client:
        with observe(
            chapter="02",
            component="lcel",
            mode="LIVE",
            allow_external=True,
        ):
            pass

        client.assert_not_called()


def test_explicit_agent_routing(trace_env):
    with patch("langsmith.Client") as factory, \
         patch("langsmith.agent_address") as address, \
         patch("langsmith.tracing_context") as context:

        fake_client = MagicMock()
        factory.return_value = fake_client

        context.return_value = MagicMock()

        with observe(
            chapter="02",
            component="lcel",
            mode="LIVE",
            allow_external=True,
        ):
            pass

        address.assert_called_once_with(
            id="synthetic-agent",
            environment="local",
        )

        options = context.call_args.kwargs

        assert options["enabled"] is True
        assert options["client"] is fake_client
        assert options["address"] is address.return_value
        assert "chapter02" in options["tags"]

        fake_client.flush.assert_called_once()


def test_observed_failure_not_retried(trace_env):
    calls = []

    with patch("langsmith.Client") as factory, \
         patch("langsmith.agent_address"), \
         patch("langsmith.tracing_context") as context:

        context.return_value = MagicMock()

        with pytest.raises(RuntimeError):
            with observe(
                chapter="02",
                component="lcel",
                mode="LIVE",
                allow_external=True,
            ):
                calls.append(1)
                raise RuntimeError("Synthetic failure")

        assert len(calls) == 1

        factory.return_value.flush.assert_called_once()


def test_flush_failure_does_not_repeat_operation(trace_env):
    calls = []

    with patch("langsmith.Client") as factory, \
         patch("langsmith.agent_address"), \
         patch("langsmith.tracing_context") as context:

        context.return_value = MagicMock()

        factory.return_value.flush.side_effect = (
            RuntimeError("Synthetic flush failure")
        )

        with observe(
            chapter="02",
            component="lcel",
            mode="LIVE",
            allow_external=True,
        ):
            calls.append(1)

        assert len(calls) == 1
