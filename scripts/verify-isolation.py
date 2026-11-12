"""Check all service database ownership boundaries using the local PostgreSQL container."""
import subprocess

ROLES = ["mortgage_core", "integrations", "ai_agents"]


def main():
    # Only the infrastructure verification process uses the admin role.
    sql = """
      SELECT r.rolname, d.datname,
             has_database_privilege(r.rolname, d.datname, 'CONNECT'),
             r.rolsuper, r.rolcreatedb, r.rolcreaterole
      FROM pg_roles r CROSS JOIN pg_database d
      WHERE r.rolname IN ('mortgage_core', 'integrations', 'ai_agents')
        AND d.datname IN ('mortgage_core', 'integrations', 'ai_agents', 'postgres', 'template1')
      ORDER BY r.rolname, d.datname;
    """
    result = subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "psql", "-U", "maestro_admin", "-d", "postgres", "-At", "-c", sql],
        check=True, capture_output=True, text=True,
    )
    rows = result.stdout.strip().splitlines()
    assert len(rows) == 15, "Expected a complete role/database permission matrix"
    for row in rows:
        role, database, allowed, superuser, createdb, createrole = row.split("|")
        assert (allowed == "t") == (role == database), f"Unexpected CONNECT grant: {role}/{database}"
        assert [superuser, createdb, createrole] == ["f", "f", "f"]
    print("PASS: all service roles connect only to their own database; no administrative privileges")


if __name__ == "__main__":
    main()
