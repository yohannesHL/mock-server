# SDK guide

The ESM SDK calls Mock Server's management API. It requires Node.js `>=24` and a running Mock Server. It uses Node's built-in `fetch` and has no runtime dependency.

Bundled provider environments are starting documents. They do not know the endpoint paths or response shapes used by a particular app. Use the SDK to configure the app's API routes, whether you create the environment in code or start with an environment from the portal or CLI.

## Install and connect

Install from this repository in the application being developed:

```sh
npm install github:yohannesHL/mock-server
```

```js
import { MockServerClient } from "mock-server/sdk";

const mock = new MockServerClient({
  baseUrl: process.env.MOCK_SERVER_URL ?? "http://127.0.0.1:4310",
});
```

The client's `baseUrl` is the management API origin. The `url` returned by `deploy()` is the API base URL for the application under test.

## Create an app-specific environment and routes

Pass `routes` to `createEnvironment()` to create a custom Mockoon environment and add all the app's routes through the SDK:

```js
const environment = await mock.createEnvironment({
  name: "Support Portal API",
  slug: "support-portal",
  routes: [
    {
      method: "GET",
      path: "/api/tickets",
      body: JSON.stringify([{ id: "ticket-1", subject: "Cannot sign in", status: "open" }]),
    },
    {
      method: "POST",
      path: "/api/tickets",
      statusCode: 201,
      body: JSON.stringify({ id: "ticket-2", status: "open" }),
    },
  ],
});

const deployed = await mock.deploy(environment.id);
console.log(deployed.url);
```

`createEnvironment()` builds a blank Mockoon environment when given `routes` without a `templateId` or `data`, then creates each route. It can also add routes to an environment created from a template or full document.

For a complete support portal API with session, ticket list, ticket detail, and ticket creation, see [`examples/sdk/create-support-portal.mjs`](../examples/sdk/create-support-portal.mjs).

## Modify portal-configured responses for tests

The portal UI can be used to create and inspect an environment. The app's test runner can retrieve it by environment ID, replace the configured response for one test scenario, run the UI, and restore the original response. [`examples/playwright/portal-response-scenarios.spec.mjs`](../examples/playwright/portal-response-scenarios.spec.mjs) demonstrates this workflow with Playwright.

The SDK methods used by the test runner are `getEnvironment()`, `updateRoute()`, and `deploy()`. Updating a route on an active environment redeploys it before the API request returns. Keep scenario tests serial when they mutate the same environment.

## Routes, response scenarios, and environment documents

`addRoute(environmentId, input)` creates a route. `updateRoute(environmentId, routeId, input)` replaces the route configuration while keeping its route ID. Both return the resulting Mockoon route.

Route input accepts `method`, `path`, and either simple response properties (`body`, `statusCode`, `headers`, `latency`) or a `responses` array. Each response can have request `rules`, a `default` fallback, templating, headers, and latency. See [Response templates](responses.md).

For advanced Mockoon features, pass a full exported environment document:

```js
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile("./mocks/support-portal.json", "utf8"));
const environment = await mock.createEnvironment({ name: "Support Portal API", data });
```

The server validates imported documents and route changes with Mockoon before saving them.

## Client methods

| Method | Purpose |
| --- | --- |
| `listTemplates()` | List bundled templates and route counts. |
| `listEnvironments()` | List environments. |
| `createEnvironment(input)` | Create from routes, a template, or a full Mockoon document. |
| `getEnvironment(id)` | Read an environment and its Mockoon data. |
| `updateEnvironment(id, data)` | Replace the environment document. |
| `addRoute(id, route)` | Add a route and return it. |
| `updateRoute(id, routeId, route)` | Replace a route and return it. |
| `deleteRoute(id, routeId)` | Delete a route. |
| `deploy(id)` / `stop(id)` | Start or stop its Mockoon runtime. |
| `deleteEnvironment(id)` | Stop and delete an environment. |

`MockServerError` includes the HTTP `status` and server error `payload`. Network errors from `fetch` are passed through.

## API access

The management API does not require authentication. Project tokens are for the project CLI endpoints, not general environment management. Run the management API only on a trusted machine or network. For request paths and exact fields, see the [Management API reference](management-api.md).
