import os

import psycopg


def connect() -> psycopg.Connection:
    return psycopg.connect(
        host=os.getenv("POSTGRES_HOST", "127.0.0.1"),
        port=os.getenv("POSTGRES_PORT", "5432"),
        dbname=os.getenv("POSTGRES_DB", "resto"),
        user=os.getenv("POSTGRES_USER", "resto"),
        password=os.getenv("POSTGRES_PASSWORD", "resto_local"),
        connect_timeout=3,
    )
