# Management API reference

The management API creates, edits, deploys, and removes Mockoon environments. Its base URL is the Mock Server control-plane origin, such as `http://127.0.0.1:4310`. The supported JavaScript client is documented in the [SDK guide](sdk.md).

> The management API is unauthenticated. Keep it on a trusted machine or network.

Requests with a JSON body use `Content-Type: application/json`. The API returns JSON except for successful `DELETE` requests, which return `204 No Content`.

## Health and catalog

| Method and path | Result |
| --- | --- |
| `GET /api/health` | Service health. |
| `GET /api/templates` | Template IDs, provider names, descriptions, and route counts. |
| `GET /api/environments` | Environments and their URLs, status, and Mockoon data. |
| `GET /api/projects` | Connected CLI projects and their environments. |

## Environment lifecycle

### Create

`POST /api/environments` accepts either a bundled template or an exported Mockoon environment. For an app-specific API, the SDK can create a blank environment and add its routes:

```js
const environment = await mock.createEnvironment({
  name: "Support Portal API",
  routes: [{ method: "GET", path: "/api/tickets", body: "[]" }],
});
```

For direct API clients, provide the complete Mockoon environment as `data`, or provide a known `templateId`. Do not send both. The server validates the document, assigns runtime host and port values, and returns the environment including its stable `url`.

### Read, replace, and remove

| Method and path | Result |
| --- | --- |
| `GET /api/environments/:id` | Return the environment. |
| `PUT /api/environments/:id` | Replace its Mockoon document using `{ "data": <document> }`. |
| `DELETE /api/environments/:id` | Stop and delete it. |

Changes to a running environment are redeployed. Invalid Mockoon documents return `422`; failed redeploys keep the prior saved document.

### Deploy and stop

| Method and path | Result |
| --- | --- |
| `POST /api/environments/:id/deploy` | Start the Mockoon runtime and return the public URL. |
| `POST /api/environments/:id/stop` | Stop the runtime. |

These bodyless `POST` requests do not need a JSON content type or request body.

## Add, update, and delete routes

`POST /api/environments/:id/routes` adds a route. `PUT /api/environments/:id/routes/:routeId` replaces a route while retaining its route ID. Both accept the same route input and return the updated environment.

Simple route input:

```json
{
  "method": "GET",
  "path": "/api/health",
  "statusCode": 200,
  "body": "{\"ok\":true}",
  "headers": { "Content-Type": "application/json" },
  "latency": 20
}
```

For multiple outcomes, pass `responses` instead of the simple response fields:

```json
{
  "method": "GET",
  "path": "/api/users",
  "responses": [
    {
      "label": "Unavailable",
      "statusCode": 503,
      "body": "{\"error\":\"temporarily unavailable\"}",
      "headers": { "Content-Type": "application/json", "Retry-After": "5" },
      "latency": 250,
      "rules": [{ "target": "header", "modifier": "x-mock-scenario", "value": "unavailable", "operator": "equals" }]
    },
    {
      "label": "Generated users",
      "statusCode": 200,
      "body": "{{faker 'person.firstName'}}",
      "headers": { "Content-Type": "application/json" },
      "disableTemplating": false,
      "default": true
    }
  ]
}
```

Each response accepts `label`, `statusCode`, `body`, `headers`, `latency`, `rules`, `rulesOperator`, `disableTemplating`, `fallbackTo404`, and `default`. Header maps use string values. `rules` match request parts such as a header or query value; supported operators and targets are validated by Mockoon. See [Response templates](responses.md) for examples.

`DELETE /api/environments/:id/routes/:routeId` deletes a route. Route changes are validated before saving and redeployed if the environment is already running.

## Connected projects

Project routes are used by the CLI:

| Method and path | Authorization | Result |
| --- | --- | --- |
| `POST /api/projects` | None | Create a project and return its token once. |
| `POST /api/projects/:id/token` | None | Rotate its token and stop active project environments. |
| `POST /api/cli/start` | `Authorization: Bearer <project-token>` | Start the configured environments. |
| `POST /api/cli/heartbeat` | Project token | Keep the project active. |
| `POST /api/cli/stop` | Project token | Stop the project's runtimes. |

See [CLI and connected projects](cli.md) for configuration and lifecycle details.
