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


def insert_demo_orders(connection: psycopg.Connection) -> None:
    """Insert the fictional workshop's three service records without changing existing orders."""
    connection.execute("""
        INSERT INTO service_orders (
            number, customer_name, equipment, reported_issue, status, technician_name,
            work_performed, print_test_done, test_result, created_at, started_at,
            completed_at, updated_at, version
        ) VALUES
            (1040, 'Northside Studio', '27-inch IPS monitor',
             'Power indicator blinks and the screen stays black after standby.',
             'completed', 'Rafael Nunes', 'Replaced the faulty power board.', true,
             'The monitor woke from standby five times without a blank screen.',
             now() - interval '2 days', now() - interval '1 day', now() - interval '4 hours',
             now() - interval '4 hours', 4),
            (1041, 'Beacon Coworking', 'Dual-band Wi-Fi router',
             'Intermittent packet loss on the 5 GHz band during video calls.',
             'in_progress', 'Rafael Nunes', 'Reproduced packet loss under load.', false, '',
             now() - interval '1 day', now() - interval '3 hours', NULL,
             now() - interval '1 hour', 3),
            (1042, 'Horizon Stationery', 'Laser printer', 'The paper jams on the second page.',
             'open', NULL, '', false, '', now(), NULL, NULL, now(), 1)
        ON CONFLICT (number) DO NOTHING
    """)


def seed(database_url: str, *, only_if_empty: bool = False) -> None:
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as connection:
        if only_if_empty:
            # Serialize the empty check and insert with order writes and other API workers.
            connection.execute("LOCK TABLE service_orders IN SHARE ROW EXCLUSIVE MODE")
            if connection.execute("SELECT COUNT(*) FROM service_orders").fetchone()[0]:
                return
        insert_demo_orders(connection)


def reset(database_url: str) -> None:
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as connection:
        # Restart the owned sequence at 1043 in the same transaction as the demo rows.
        connection.execute("TRUNCATE service_orders RESTART IDENTITY")
        insert_demo_orders(connection)
        if connection.execute("SELECT to_regclass('rate_limits')").fetchone()[0] is not None:
            connection.execute("""
                DELETE FROM rate_limits WHERE window_start <= now() - interval '1 minute'
            """)


if __name__ == "__main__":
    commands = {"migrate": migrate, "seed": seed, "reset": reset}
    parser = argparse.ArgumentParser(description="Manage the service order database")
    parser.add_argument("command", choices=commands)
    command = parser.parse_args().command
    commands[command](get_settings().database_url)
    print(f"{command} completed.")
