import os

import psycopg


def connect() -> psycopg.Connection:
    database_url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
    if database_url:
        return psycopg.connect(database_url, connect_timeout=10)
    if os.getenv("VERCEL") == "1":
        raise psycopg.OperationalError("Production database URL is not configured")
    return psycopg.connect(
        host=os.getenv("POSTGRES_HOST", "127.0.0.1"),
        port=os.getenv("POSTGRES_PORT", "5432"),
        dbname=os.getenv("POSTGRES_DB", "resto"),
        user=os.getenv("POSTGRES_USER", "resto"),
        password=os.getenv("POSTGRES_PASSWORD", "resto_local"),
        connect_timeout=3,
    )
