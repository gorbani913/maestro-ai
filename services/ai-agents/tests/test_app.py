from unittest.mock import patch

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_correlation():
    request_id = "00000000-0000-4000-8000-000000000002"
    with patch("app.main.check_database"):
        response = client.get("/health", headers={"x-correlation-id": request_id})
    assert response.status_code == 200
    assert response.json()["service"] == "ai-agents"
    assert response.headers["x-correlation-id"] == request_id


def test_unready_database():
    with patch("app.main.check_database", side_effect=RuntimeError("synthetic outage")):
        response = client.get("/health")
    assert response.status_code == 503
    assert "synthetic outage" not in response.text


def test_invalid_correlation_is_replaced():
    with patch("app.main.check_database"):
        response = client.get("/health", headers={"x-correlation-id": "unsafe"})
    assert response.headers["x-correlation-id"] != "unsafe"


def test_service_boundary_ignores_tenant_header(monkeypatch):
    token = "x" * 48
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", token)
    assert client.get("/api/v1/internal/capabilities", headers={"x-tenant-id": "synthetic"}).status_code == 401
    response = client.get("/api/v1/internal/capabilities", headers={"authorization": "Bearer " + token})
    assert response.status_code == 200
    assert response.json()["mortgageMutationsAllowed"] is False


def test_boundary_fails_closed_without_configuration(monkeypatch):
    monkeypatch.delenv("INTERNAL_SERVICE_TOKEN", raising=False)
    assert client.get("/api/v1/internal/capabilities").status_code == 503
