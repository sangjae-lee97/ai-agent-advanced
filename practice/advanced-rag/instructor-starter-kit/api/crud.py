import os
import secrets
import logging
import psycopg

from pathlib import Path
from dotenv import load_dotenv
from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel, Field
from psycopg import sql

# Logger
logger = logging.getLogger(__name__)

# Environment variables
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

# CRUD Router
router = APIRouter(
    prefix="/api/crud",
    tags=["CRUD"]
)


class CrudBody(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


# Safe diagnostic logging
def log_error(stage: str, exc: Exception):
    logger.error(
        "CRUD ERROR: stage=%s, type=%s, sqlstate=%s",
        stage,
        type(exc).__name__,
        getattr(exc, "sqlstate", None)
    )


# CRUD authorization
def check_authorization(authorization: str):
    if os.getenv("CRUD_ENABLED") != "1":
        raise HTTPException(403, "CRUD is disabled")

    token = os.getenv("CRUD_API_TOKEN", "")

    if not token or not secrets.compare_digest(
        authorization.encode("utf-8"),
        ("Bearer " + token).encode("utf-8")
    ):
        raise HTTPException(
            403,
            "Unauthorized CRUD request"
        )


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
                raise HTTPException(
                    403, "DB account mismatch"
                )

            if db_schema != expected_schema:
                raise HTTPException(
                    403, "DB schema mismatch"
                )

        return conn

    except Exception as exc:
        log_error("DB_ACCOUNT_SCHEMA_CHECK", exc)
        conn.close()
        raise


# Health API
@router.get("/health")
def crud_health(
    authorization: str = Header(default="")
):
    check_authorization(authorization)

    try:
        with get_connection() as conn:
            return {
                "status": "ok",
                "module": "crud",
                "database_connected": True
            }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("HEALTH", exc)

        raise HTTPException(
            503,
            "Database connection failed"
        )


# CREATE API
@router.post("", status_code=201)
def create_item(
    body: CrudBody,
    authorization: str = Header(default="")
):
    check_authorization(authorization)

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                table = sql.Identifier(
                    os.environ["DB_SCHEMA"],
                    "crud_test"
                )

                cur.execute(
                    sql.SQL("""
                        INSERT INTO {} (content)
                        VALUES (%s)
                        RETURNING id, content, created_at
                    """).format(table),
                    (body.content,)
                )

                row = cur.fetchone()

            conn.commit()

            return {
                "status": "success",
                "operation": "CREATE",
                "id": row[0],
                "content": row[1],
                "created_at": row[2]
            }

    except HTTPException:
        raise

    except Exception as exc:
        log_error("CREATE", exc)

        raise HTTPException(
            503,
            "Data creation failed"
        )
