
import os
import secrets
import logging
import psycopg

from pathlib import Path
from dotenv import load_dotenv
from fastapi import APIRouter, HTTPException, Header, Depends, Response
from pydantic import BaseModel, Field
from psycopg import sql

logger = logging.getLogger(__name__)

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


# Safe diagnostic logging
def log_error(stage: str, exc: Exception):
    if os.getenv("CRUD_DEBUG", "0") != "1":
        return

    logger.error(
        "CRUD ERROR: stage=%s, type=%s, sqlstate=%s",
        stage,
        type(exc).__name__,
        getattr(exc, "sqlstate", None)
    )


# Authorization
def check_authorization(
    authorization: str = Header(default="")
):
    if os.getenv("CRUD_ENABLED") != "1":
        raise HTTPException(403, "CRUD is disabled")

    token = os.getenv("CRUD_API_TOKEN", "")

    if not token or not secrets.compare_digest(
        authorization.encode("utf-8"),
        ("Bearer " + token).encode("utf-8")
    ):
        raise HTTPException(
            403, "Unauthorized CRUD request"
        )


# Apply authorization to all CRUD endpoints
router = APIRouter(
    prefix="/api/crud",
    tags=["CRUD"],
    dependencies=[Depends(check_authorization)]
)


class CrudBody(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


# Supabase PostgreSQL connection
def get_connection():
    if os.getenv("CRUD_ENABLED") != "1":
        raise HTTPException(403, "CRUD is disabled")

    try:
        conn = psycopg.connect(
            host=os.environ["DB_HOST"],
            port=int(os.environ["DB_PORT"]),
            dbname=os.environ["DB_NAME"],
            user=os.environ["DB_USER"],
            password=os.environ["DB_PASSWORD"],
            sslmode=os.environ["DB_SSLMODE"],
            connect_timeout=10
        )
    except Exception as exc:
        log_error("DB_CONNECT", exc)
        raise

    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT current_user, current_schema()"
            )

            db_user, db_schema = cur.fetchone()

            expected_user = os.environ["DB_USER"].split(".")[0]
            expected_schema = os.environ["DB_SCHEMA"]

            if db_user != expected_user:
                raise HTTPException(403, "DB account mismatch")

            if db_schema != expected_schema:
                raise HTTPException(403, "DB schema mismatch")

        return conn

    except Exception as exc:
        log_error("DB_ACCOUNT_SCHEMA_CHECK", exc)
        conn.close()
        raise


# Personal schema table
def get_table():
    return sql.Identifier(
        os.environ["DB_SCHEMA"],
        "crud_test"
    )


def serialize_row(row):
    return {
        "id": row[0],
        "content": row[1],
        "created_at": row[2]
    }


# HEALTH API
@router.get("/health")
def crud_health(response: Response):
    response.headers["Cache-Control"] = "no-store"

    try:
        with get_connection():
            pass

        return {
            "status": "ok",
            "module": "crud",
            "database_connected": True
        }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("HEALTH", exc)
        raise HTTPException(503, "Database connection failed")


# CREATE - INSERT
@router.post("", status_code=201)
def create_item(body: CrudBody):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    sql.SQL("""
                        INSERT INTO {} (content)
                        VALUES (%s)
                        RETURNING id, content, created_at
                    """).format(get_table()),
                    (body.content,)
                )

                row = cur.fetchone()

        return {
            "status": "success",
            "operation": "CREATE",
            **serialize_row(row)
        }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("CREATE", exc)
        raise HTTPException(503, "Data creation failed")


# READ - SELECT
@router.get("")
def read_items(response: Response):
    response.headers["Cache-Control"] = "no-store"

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    sql.SQL("""
                        SELECT id, content, created_at
                        FROM {}
                        ORDER BY id DESC
                        LIMIT 100
                    """).format(get_table())
                )

                rows = cur.fetchall()

        return {
            "status": "success",
            "operation": "READ",
            "count": len(rows),
            "items": [serialize_row(row) for row in rows]
        }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("READ", exc)
        raise HTTPException(503, "Data retrieval failed")


# UPDATE
@router.put("/{item_id}")
def update_item(item_id: int, body: CrudBody):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    sql.SQL("""
                        UPDATE {}
                        SET content = %s
                        WHERE id = %s
                        RETURNING id, content, created_at
                    """).format(get_table()),
                    (body.content, item_id)
                )

                row = cur.fetchone()

                if row is None:
                    raise HTTPException(404, "Item not found")

        return {
            "status": "success",
            "operation": "UPDATE",
            **serialize_row(row)
        }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("UPDATE", exc)
        raise HTTPException(503, "Data update failed")


# DELETE
@router.delete("/{item_id}")
def delete_item(item_id: int):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    sql.SQL("""
                        DELETE FROM {}
                        WHERE id = %s
                        RETURNING id
                    """).format(get_table()),
                    (item_id,)
                )

                row = cur.fetchone()

                if row is None:
                    raise HTTPException(404, "Item not found")

        return {
            "status": "success",
            "operation": "DELETE",
            "id": row[0]
        }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("DELETE", exc)
        raise HTTPException(503, "Data deletion failed")
