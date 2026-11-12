FROM python:3.12-slim
WORKDIR /bootstrap
COPY infrastructure/docker/rabbitmq/bootstrap.py .
USER 10001:10001
CMD ["python", "bootstrap.py"]
