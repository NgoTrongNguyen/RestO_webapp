from pathlib import Path

from .database import connect

MIGRATIONS_DIR = Path(__file__).resolve().parents[1] / "migrations"


def migrate() -> None:
    migrations = sorted(MIGRATIONS_DIR.glob("[0-9][0-9][0-9]_*.sql"))
    if not migrations:
        raise RuntimeError("No SQL migrations found")
    applied_now = []
    with connect() as connection:
        connection.execute("SELECT pg_advisory_xact_lock(hashtext('resto_schema_migrations'))")
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                filename text PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
            """
        )
        applied = {row[0] for row in connection.execute("SELECT filename FROM schema_migrations")}
        for migration in migrations:
            if migration.name in applied:
                continue
            connection.execute(migration.read_text(encoding="utf-8"))
            connection.execute("INSERT INTO schema_migrations (filename) VALUES (%s)", (migration.name,))
            applied_now.append(migration.name)

    for filename in applied_now:
        print(f"Applied migration {filename}", flush=True)


if __name__ == "__main__":
    migrate()
