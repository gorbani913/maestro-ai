"""Idempotent development topology provisioning. Never prints credentials."""
import base64
import json
import os
from urllib.request import Request, urlopen

EVENT = "maestro.synthetic.requested.v1"
VHOST = "maestro"
base_url = "http://rabbitmq:15672/api"
credential = base64.b64encode(
    ("maestro_admin:" + os.environ["RABBITMQ_ADMIN_PASSWORD"]).encode()
).decode()


def put(path, body):
    data = json.dumps(body).encode()
    request = Request(
        base_url + path, data=data, method="PUT",
        headers={"Authorization": "Basic " + credential, "Content-Type": "application/json"},
    )
    with urlopen(request, timeout=10) as response:
        response.read()


def bind(exchange, queue):
    request = Request(
        base_url + f"/bindings/{VHOST}/e/{exchange}/q/{queue}",
        data=json.dumps({"routing_key": EVENT, "arguments": {}}).encode(), method="POST",
        headers={"Authorization": "Basic " + credential, "Content-Type": "application/json"},
    )
    with urlopen(request, timeout=10) as response:
        response.read()


put(f"/vhosts/{VHOST}", {})
for name, kind in [("maestro.events", "topic"), ("maestro.retry", "direct"), ("maestro.dead-letter", "direct")]:
    put(f"/exchanges/{VHOST}/{name}", {"type": kind, "durable": True, "auto_delete": False, "internal": False, "arguments": {}})

# Quorum queues + at-least-once dead lettering keep the TTL retry handoff durable.
for name, arguments in [
    ("integrations.synthetic.v1", {"x-queue-type": "quorum", "x-dead-letter-exchange": "maestro.dead-letter", "x-dead-letter-routing-key": EVENT, "x-delivery-limit": 5}),
    ("integrations.synthetic.v1.retry", {"x-queue-type": "quorum", "x-message-ttl": 5000, "x-dead-letter-exchange": "maestro.events", "x-dead-letter-routing-key": EVENT}),
    ("integrations.synthetic.v1.dead", {"x-queue-type": "quorum"}),
]:
    put(f"/queues/{VHOST}/{name}", {"durable": True, "auto_delete": False, "arguments": arguments})
put(f"/policies/{VHOST}/safe-dead-letter", {
    "pattern": r"^integrations\.synthetic\.v1(\.retry)?$",
    "apply-to": "quorum_queues", "priority": 10,
    "definition": {"dead-letter-strategy": "at-least-once", "overflow": "reject-publish"},
})
bind("maestro.events", "integrations.synthetic.v1")
bind("maestro.retry", "integrations.synthetic.v1.retry")
bind("maestro.dead-letter", "integrations.synthetic.v1.dead")

for name, password_env, permissions in [
    ("mortgage_publisher", "MORTGAGE_RABBITMQ_PASSWORD",
     {"configure": "^$", "write": "^maestro\\.events$", "read": "^$"}),
    ("integrations_consumer", "INTEGRATIONS_RABBITMQ_PASSWORD",
     {"configure": "^$", "write": "^maestro\\.(retry|dead-letter)$", "read": "^integrations\\.synthetic\\.v1$"}),
]:
    put(f"/users/{name}", {"password": os.environ[password_env], "tags": ""})
    put(f"/permissions/{VHOST}/{name}", permissions)
    # Topic permissions additionally constrain the publisher's routing key.
    if name == "mortgage_publisher":
        put(f"/topic-permissions/{VHOST}/{name}", {
            "exchange": "maestro.events", "write": "^maestro\\.synthetic\\.requested\\.v1$", "read": "^$",
        })
print(json.dumps({"service": "rabbitmq-bootstrap", "message": "topology_ready", "correlationId": None}))
