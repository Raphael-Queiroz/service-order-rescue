import argparse
from pathlib import Path

import psycopg

from app.config import get_settings
from app.db import CONNECT_TIMEOUT_SECONDS


def migrate(database_url: str) -> None:
    directory = Path(__file__).with_name("migrations")
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as connection:
        connection.execute("SELECT pg_advisory_xact_lock(10420001)")
        connection.execute("""
            CREATE TABLE IF NOT EXISTS schema_migrations (
                filename text PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        applied = {row[0] for row in connection.execute("SELECT filename FROM schema_migrations")}
        for path in sorted(directory.glob("*.sql")):
            if path.name not in applied:
                connection.execute(path.read_text(encoding="utf-8"))
                connection.execute("INSERT INTO schema_migrations VALUES (%s)", (path.name,))


def seed(database_url: str) -> None:
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as connection:
        connection.execute("""
            INSERT INTO service_orders (number, customer_name, equipment, reported_issue)
            VALUES (1042, 'Papelaria Horizonte', 'Laser printer',
                    'The paper jams on the second page.')
            ON CONFLICT (number) DO NOTHING
        """)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Manage the service order database")
    parser.add_argument("command", choices=("migrate", "seed"))
    command = parser.parse_args().command
    database_url = get_settings().database_url
    {"migrate": migrate, "seed": seed}[command](database_url)
    print(f"{command} completed.")
