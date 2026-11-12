FROM postgres:17-alpine
COPY infrastructure/docker/postgres/init-databases.sh /docker-entrypoint-initdb.d/01-databases.sh
COPY infrastructure/docker/postgres/provision-realty.sh /opt/maestro/provision-realty.sh
RUN chmod 0644 /docker-entrypoint-initdb.d/01-databases.sh
