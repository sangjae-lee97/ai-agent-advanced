"""Shared observability for SAFETY / LAB.

Explicit LangSmith Agent routing.
Tracing is disabled by default.
No model retries or fallback execution.
"""

import logging
import os
from contextlib import contextmanager

log = logging.getLogger("instructor_poc.observability")


def tracing_enabled():
    return (
        os.getenv("LANGSMITH_TRACING", "")
        .strip()
        .lower() == "true"
    )


def trace_settings():
    required = (
        "LANGSMITH_API_KEY",
        "LANGSMITH_ENDPOINT",
        "LANGSMITH_AGENT_ID",
        "LANGSMITH_AGENT_ENVIRONMENT",
    )

    missing = [
        name for name in required
        if not os.getenv(name, "").strip()
    ]

    if missing:
        raise ValueError(
            "Missing tracing settings: "
            + ", ".join(missing)
        )

    conflicts = [
        name for name in (
            "LANGSMITH_PROJECT",
            "LANGCHAIN_PROJECT",
            "LANGCHAIN_SESSION",
        )
        if os.getenv(name, "").strip()
    ]

    if conflicts:
        raise ValueError(
            "Conflicting tracing destination: "
            + ", ".join(conflicts)
        )

    return {
        "agent_id": os.environ["LANGSMITH_AGENT_ID"],
        "environment": os.environ[
            "LANGSMITH_AGENT_ENVIRONMENT"
        ],
    }


@contextmanager
def observe(
    *,
    chapter,
    component,
    mode,
    allow_external=False,
):
    """Trace only explicitly permitted operations."""

    from langsmith import tracing_context

    if not allow_external or not tracing_enabled():
        with tracing_context(enabled=False):
            yield
        return

    from langsmith import Client, agent_address

    settings = trace_settings()

    address = agent_address(
        id=settings["agent_id"],
        environment=settings["environment"],
    )

    client = Client()

    try:
        with tracing_context(
            address=address,
            enabled=True,
            client=client,
            tags=[
                "safety-lab",
                f"chapter{chapter}",
                component,
                mode.lower(),
            ],
            metadata={
                "application": "SAFETY / LAB",
                "chapter": chapter,
                "component": component,
                "mode": mode,
            },
        ):
            yield
    finally:
        try:
            client.flush()
        except Exception as exc:
            log.warning(
                "Trace flush failed: %s",
                type(exc).__name__,
            )
