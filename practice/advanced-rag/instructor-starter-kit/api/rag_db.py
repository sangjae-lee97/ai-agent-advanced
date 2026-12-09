import os
import json
import math
from contextlib import contextmanager

import psycopg
from psycopg import sql
from psycopg.rows import dict_row


def db_backend():
    backend = os.getenv("RAG_DB_BACKEND", "supabase")

    if backend not in ("supabase", "postgres"):
        raise ValueError("Invalid RAG_DB_BACKEND")

    return backend


@contextmanager
def get_connection():
    schema = os.environ["DB_SCHEMA"]
    expected_user = os.environ["DB_USER"].split(".")[0]

    with psycopg.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ["DB_PORT"]),
        dbname=os.environ["DB_NAME"],
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        sslmode=os.environ["DB_SSLMODE"],
        connect_timeout=10,
        options="-c statement_timeout=30000"
    ) as conn:

        with conn.cursor() as cur:
            cur.execute("SELECT current_user, current_schema()")
            db_user, db_schema = cur.fetchone()

            if db_user != expected_user:
                raise RuntimeError("DB account mismatch")

            if db_schema != schema:
                raise RuntimeError("DB schema mismatch")

        yield conn


def get_table():
    return sql.Identifier(
        os.environ["DB_SCHEMA"],
        "poc_chunks"
    )


def vector_text(vector):
    if len(vector) != 1536:
        raise ValueError("Invalid embedding dimension")

    if not all(math.isfinite(x) for x in vector):
        raise ValueError("Invalid embedding values")

    return json.dumps(vector, allow_nan=False)


def upsert_chunks(rows):
    values = [
        (
            row["id"],
            row["source"],
            row["page"],
            row["content"],
            vector_text(row["embedding"])
        )
        for row in rows
    ]

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.executemany(
                sql.SQL("""
                    INSERT INTO {} (
                        id, source, page, content, embedding
                    )
                    VALUES (
                        %s, %s, %s, %s,
                        %s::extensions.vector
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        source = EXCLUDED.source,
                        page = EXCLUDED.page,
                        content = EXCLUDED.content,
                        embedding = EXCLUDED.embedding
                """).format(get_table()),
                values
            )


def search_chunks(vector, match_count=4):
    vector = vector_text(vector)
    limit = min(max(int(match_count), 1), 10)

    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                sql.SQL("""
                    SELECT
                        id,
                        source,
                        page,
                        content,
                        1 - (
                            embedding OPERATOR(extensions.<=>)
                            %s::extensions.vector
                        ) AS similarity
                    FROM {}
                    ORDER BY
                        embedding OPERATOR(extensions.<=>)
                        %s::extensions.vector
                    LIMIT %s
                """).format(get_table()),
                (vector, vector, limit)
            )

            return cur.fetchall()