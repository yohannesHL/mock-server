# Deployment

Mock Server runs on one host. It serves the dashboard and management API from the base domain and routes each deployed environment's subdomain to its isolated Mockoon runtime.

## Docker Compose

```sh
cp .env.example .env
docker compose up --build -d
```

Compose builds the production image and persists the database and runtime state in the `mock-server-data` volume. Check service health at `/api/health`.

## Hostnames and TLS

Set `BASE_DOMAIN` to the public DNS name used by the service, without a scheme or port, for example `mocks.example.com`. Route both `mocks.example.com` and `*.mocks.example.com` to the service through a TLS reverse proxy. The root domain serves the UI and management API; each environment hostname serves its Mockoon routes.

The application listens on `HOST:PORT`, defaulting to `[::]:4310`. Keep that origin reachable from the reverse proxy. Set `PORT` if the host port or container mapping needs to change.

## Persistent storage

Keep `DATA_DIR` and `DATABASE_URL` on persistent storage. The default database is `data/mock-server.db`; Docker Compose sets both paths to the mounted `/app/data` volume. Runtime state is restored when the service restarts.

## Network access

The management API does not enforce authentication. Do not expose it directly to the public internet. Restrict the dashboard and control-plane origin to a trusted network or place an access layer in front of it. The project token protects the CLI project endpoints only.

## Local combined server

For one local process that serves both UI and API:

```sh
npm run build
npm start
```

The combined service listens on port `4310` by default. For hot reload during development, use `npm run dev`; Vite serves the dashboard on port `5173` and proxies API requests to the API service on port `4310`.
