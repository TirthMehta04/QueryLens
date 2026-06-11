import os
import mysql.connector  # type: ignore
from mysql.connector import pooling  # type: ignore
from dotenv import load_dotenv

load_dotenv()  # reads backend/.env into os.environ

# ---------------------------------------------------------------------------
# Connection pool — created once when the module is first imported.
# pool_size=5 means up to 5 simultaneous DB connections.
# If all are busy, new requests wait instead of crashing.
# ---------------------------------------------------------------------------
_pool = pooling.MySQLConnectionPool(
    pool_name="optimizer_pool",
    pool_size=5,
    host=os.getenv("MYSQL_HOST", "localhost"),
    port=int(os.getenv("MYSQL_PORT", 3306)),
    user=os.getenv("MYSQL_USER"),
    password=os.getenv("MYSQL_PASSWORD"),
    database=os.getenv("MYSQL_DATABASE"),
    autocommit=True,          # We're mostly running SELECT/EXPLAIN, so fine here
    connection_timeout=10,
)


def get_connection():
    """
    Borrow a connection from the pool.
    Always use this inside a `with` block or call .close() when done —
    closing returns the connection back to the pool, not to the server.
    """
    return _pool.get_connection()


def test_connection() -> dict:
    """
    Quick health-check: returns server version if successful.
    Called by the /health endpoint on startup.
    """
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT VERSION()")
        version = cursor.fetchone()[0]
        cursor.close()
        return {"status": "ok", "mysql_version": version}
    finally:
        conn.close()  # returns to pool