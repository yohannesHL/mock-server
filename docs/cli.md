# CLI and connected projects

The CLI is for an application repository that needs one or more mock APIs while the app is being developed or tested. Each repository keeps its own `mock-server.config.json` and can refer to local Mockoon files. The CLI sends those definitions to Mock Server; the host runs the Mockoon processes and returns a base URL for each environment.

The CLI reads Mock Server configuration. It does not discover or change the application's provider SDK settings. Point the app's API client at the printed mock URL.

## Create a project token

1. In the dashboard, open **Projects** and select **Connect project**.
2. Enter the name used by the project config and save the token. It is shown once.
3. Keep `MOCK_SERVER_TOKEN` out of source control. The server stores the token hashed.

## Configure the consuming repository

Create `mock-server.config.json` in the app repository:

```json
{
  "name": "support-portal-demo",
  "server": "http://127.0.0.1:4310",
  "environments": [
    { "name": "Support Portal API", "slug": "support", "file": "./mocks/support-portal-api.json" }
  ]
}
```

The project `name` must match the registered project name. `server` is optional if `MOCK_SERVER_URL` is set in the shell. Each environment supports:

- `template` or `templateId`: a bundled template ID returned by `GET /api/templates`.
- `file`: a path to a full Mockoon environment JSON file, relative to `mock-server.config.json`.
- `data`: a complete Mockoon environment document embedded in the config.

An environment also has a required `name` and optional `slug`. The server combines the project slug and environment slug for its host, for example `user-portal-users.mockserver.localhost`.

The CLI reads `file` locally and sends its JSON document to Mock Server. This lets every consuming repository keep its own mock definitions. Template-based environments retain dashboard edits when restarted. File and inline definitions are sent on each start and replace the saved environment document.

## Start the CLI

Run it from the app repository. If you cloned this project beside the app:

```sh
export MOCK_SERVER_URL=http://127.0.0.1:4310
export MOCK_SERVER_TOKEN='your-project-token'
node /path/to/mock-server/bin/mock-server.mjs start --project .
```

The CLI also accepts `--config /path/to/mock-server.config.json`. `mock-server project start` is an alias for `mock-server start`. The CLI prints each environment's URL at startup. Store those URLs in the app's local environment and set the relevant API client base URL accordingly. A test runner can use `listEnvironments()` to find the project environment by its prefixed slug, then use `getEnvironment()` and `updateRoute()` to select scenario responses.

## Runtime lifecycle

The CLI sends a heartbeat every 10 seconds. Press `Ctrl+C` to call the stop endpoint and stop the project's environments. If the CLI exits without stopping cleanly, the server expires the connection after about 30 seconds. Starting again with the same token updates the existing project environments and removes any that are no longer in the config.

[`examples/cli-project/`](../examples/cli-project/) contains a project config with a Support Portal Mockoon file stored beside it. The test suite can still use the SDK to change route responses while the CLI keeps the environment active. See the [SDK guide](sdk.md) for the management client.
