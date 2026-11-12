"""Synthetic, repeatable end-to-end check. Requires a running Compose stack."""
import json
import os
import time
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

# Local operator credentials must never pass through a system HTTP proxy.
opener = build_opener(ProxyHandler({}))


def local_environment():
    values = {}
    path = Path(__file__).resolve().parents[1] / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key] = value
    return {**values, **os.environ}


def request(url, method="GET", body=None, headers=None):
    data = None if body is None else json.dumps(body).encode()
    req = Request(url, data=data, method=method, headers={"Content-Type": "application/json", **(headers or {})})
    with opener.open(req, timeout=5) as response:
        return response.status, response.read(), response.headers


def main():
    env = local_environment()
    token = env["MORTGAGE_SERVICE_TOKEN"]
    correlation_id = str(uuid.uuid4())
    headers = {"Authorization": "Bearer " + token, "x-correlation-id": correlation_id}
    receipt_headers = {"Authorization": "Bearer " + env["INTEGRATIONS_SERVICE_TOKEN"], "x-correlation-id": correlation_id}
    for port in [3001, 3002, 3003, 3004, 8000]:
        status, body, response_headers = request(f"http://127.0.0.1:{port}/health", headers={"x-correlation-id": correlation_id})
        assert status == 200 and json.loads(body)["status"] == "ok"
        assert response_headers["x-correlation-id"] == correlation_id
    _, html, _ = request("http://127.0.0.1:3000")
    assert b"Maestro" in html and b"One clear direction" in html
    print("PASS: frontend and all backend health endpoints")

    # Identity fixtures exist only in unit tests. Neither headers nor service tokens
    # may turn the public gateway into an unauthenticated entitlement oracle.
    for product, service_port, token_key in [
        ("mortgage", 3002, "MORTGAGE_SERVICE_TOKEN"),
        ("realty", 3004, "REALTY_SERVICE_TOKEN"),
    ]:
        service_headers = {"Authorization": "Bearer " + env[token_key], "x-correlation-id": correlation_id}
        _, body, _ = request(f"http://127.0.0.1:{service_port}/api/v1/internal/capabilities", headers=service_headers)
        assert json.loads(body) == {"product": product, "service": product + "-core", "customerDataEnabled": False}
        try:
            request(f"http://127.0.0.1:3001/api/v1/{product}/capabilities", headers={
                **service_headers, "x-tenant-id": str(uuid.uuid4()), "x-products": "complete", "x-role": "admin",
            })
            raise AssertionError("Unverified product request was accepted")
        except HTTPError as error:
            assert error.code == 401
    try:
        request("http://127.0.0.1:3004/api/v1/internal/capabilities", headers=headers)
        raise AssertionError("Mortgage credential was accepted at Realty")
    except HTTPError as error:
        assert error.code == 401
    for path in ["/api/v1/realty/borrowers", "/api/v1/mortgage/borrowers", "/api/v1/internal/borrowers"]:
        try:
            request("http://127.0.0.1:3004" + path, headers={"Authorization": "Bearer " + env["REALTY_SERVICE_TOKEN"]})
            raise AssertionError("Realty exposed a mortgage data path")
        except HTTPError as error:
            assert error.code == 404
    print("PASS: both product service boundaries authenticated; public product routes deny unverified identities; Realty has no mortgage data paths")

    publisher = "http://127.0.0.1:3002/api/v1/internal/synthetic-events"
    for bad_headers in [{}, {"x-tenant-id": str(uuid.uuid4())}]:
        try:
            request(publisher, "POST", {}, bad_headers)
            raise AssertionError("Untrusted request was accepted")
        except HTTPError as error:
            assert error.code == 401
    try:
        request(publisher, "POST", {"tenantId": str(uuid.uuid4())}, headers)
        raise AssertionError("Client tenant was accepted")
    except HTTPError as error:
        assert error.code == 400
    print("PASS: service credential required; client tenant context rejected")

    event_id = str(uuid.uuid4())
    receipt_url = f"http://127.0.0.1:3003/api/v1/internal/synthetic-events/{event_id}"
    _, published, _ = request(publisher, "POST", {"eventId": event_id}, headers)
    assert json.loads(published)["correlationId"] == correlation_id
    for _ in range(60):
        try:
            _, body, _ = request(receipt_url, headers=receipt_headers)
            receipt = json.loads(body)
            break
        except HTTPError as error:
            if error.code != 404:
                raise
            time.sleep(0.5)
    else:
        raise AssertionError("Consumer did not persist the synthetic event")
    assert receipt["eventId"] == event_id and receipt["correlationId"] == correlation_id
    assert receipt["receiptCount"] == 1

    for _ in range(3):
        request(publisher, "POST", {"eventId": event_id}, headers)
    time.sleep(2)
    _, body, _ = request(receipt_url, headers=receipt_headers)
    duplicate_receipt = json.loads(body)
    assert duplicate_receipt == receipt
    print(f"PASS: event {event_id} published, consumed, correlated, and replayed with one durable receipt")


if __name__ == "__main__":
    main()
