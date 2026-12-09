import math

import pytest

from api import rag_db


def test_backend_postgres(monkeypatch):
    monkeypatch.setenv("RAG_DB_BACKEND", "postgres")

    assert rag_db.db_backend() == "postgres"


def test_backend_supabase(monkeypatch):
    monkeypatch.setenv("RAG_DB_BACKEND", "supabase")

    assert rag_db.db_backend() == "supabase"


def test_backend_default(monkeypatch):
    monkeypatch.delenv("RAG_DB_BACKEND", raising=False)

    assert rag_db.db_backend() == "supabase"


def test_invalid_backend(monkeypatch):
    monkeypatch.setenv("RAG_DB_BACKEND", "invalid")

    with pytest.raises(ValueError):
        rag_db.db_backend()


def test_valid_vector():
    vector = [1.0] + [0.0] * 1535

    result = rag_db.vector_text(vector)

    assert isinstance(result, str)


@pytest.mark.parametrize("dimension", [0, 4, 1535, 1537])
def test_invalid_vector_dimension(dimension):
    with pytest.raises(ValueError):
        rag_db.vector_text([0.0] * dimension)


@pytest.mark.parametrize("value", [math.nan, math.inf, -math.inf])
def test_invalid_vector_value(value):
    vector = [value] + [0.0] * 1535

    with pytest.raises(ValueError):
        rag_db.vector_text(vector)


def test_personal_table(monkeypatch):
    monkeypatch.setenv(
        "DB_SCHEMA",
        "ax2_sangjae_lee97"
    )

    assert rag_db.get_table().as_string() == (
        '"ax2_sangjae_lee97"."poc_chunks"'
    )