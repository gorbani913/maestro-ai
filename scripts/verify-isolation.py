"""Check all service database ownership boundaries using the local PostgreSQL container."""
import subprocess

ROLES = ["mortgage_core", "realty_core", "integrations", "ai_agents"]


def main():
    # Only the infrastructure verification process uses the admin role.
    sql = """
      SELECT r.rolname, d.datname,
             has_database_privilege(r.rolname, d.datname, 'CONNECT'),
             r.rolsuper, r.rolcreatedb, r.rolcreaterole
      FROM pg_roles r CROSS JOIN pg_database d
      WHERE r.rolname IN ('mortgage_core', 'realty_core', 'integrations', 'ai_agents')
        AND d.datname IN ('mortgage_core', 'realty_core', 'integrations', 'ai_agents', 'postgres', 'template1')
      ORDER BY r.rolname, d.datname;
    """
    result = subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "psql", "-U", "maestro_admin", "-d", "postgres", "-At", "-c", sql],
        check=True, capture_output=True, text=True,
    )
    rows = result.stdout.strip().splitlines()
    assert len(rows) == len(ROLES) * (len(ROLES) + 2), "Expected a complete role/database permission matrix"
    for row in rows:
        role, database, allowed, superuser, createdb, createrole = row.split("|")
        assert (allowed == "t") == (role == database), f"Unexpected CONNECT grant: {role}/{database}"
        assert [superuser, createdb, createrole] == ["f", "f", "f"]
    print("PASS: all service roles connect only to their own database; no administrative privileges")
    # Prove an actual TCP login cannot cross the Realty-to-Mortgage data boundary.
    denied = subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "sh", "-c",
         'PGPASSWORD="$REALTY_DB_PASSWORD" psql -h 127.0.0.1 -U realty_core -d mortgage_core -c "SELECT 1"'],
        capture_output=True, text=True,
    )
    assert denied.returncode != 0 and "permission denied for database" in denied.stderr, "Expected explicit cross-product database denial"
    print("PASS: Realty database credentials cannot connect to the Mortgage database")


if __name__ == "__main__":
    main()
