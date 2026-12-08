# Quick start

## Start Mock Server locally

Requirements: Node.js `>=24 <27` and npm.

```sh
git clone https://github.com/yohannesHL/mock-server.git
cd mock-server
npm install
cp .env.example .env
npm run dev
```

The dashboard is at <http://127.0.0.1:5173>; the management API and mock runtime use port `4310`.

## Create an app-specific route

Bundled provider environments are starting documents, not configured endpoints for your app. Use the SDK to create a support portal environment with a route that matches the app's API:

```sh
npm install github:yohannesHL/mock-server
```

```js
import { MockServerClient } from "mock-server/sdk";

const mock = new MockServerClient({ baseUrl: "http://127.0.0.1:4310" });
const environment = await mock.createEnvironment({
  name: "Support Portal API",
  routes: [{
    method: "GET",
    path: "/api/tickets",
    body: JSON.stringify([{ id: "ticket-1", subject: "Cannot sign in", status: "open" }]),
  }],
});
const deployed = await mock.deploy(environment.id);
console.log(deployed.url);
```

Configure the support portal app's API base URL to `deployed.url`. See [`examples/sdk/create-support-portal.mjs`](../examples/sdk/create-support-portal.mjs) for all routes and [Response templates](responses.md) for scenario-driven responses.

## Run portal response scenarios

The Playwright example uses an environment you can inspect in the Mock Server portal. Copy its environment ID from the details view, set the app's API base URL to that environment's URL, then copy [`examples/playwright/portal-response-scenarios.spec.mjs`](../examples/playwright/portal-response-scenarios.spec.mjs) into the app's test directory. Install `@playwright/test` and the SDK in the app. The test runner retrieves the environment with the SDK, changes `GET /api/tickets` before each UI test, and restores the original response after the suite.

## Run as one process

For a built server that serves the UI and API together:

```sh
npm run build
npm start
```

See [Deployment](deployment.md) before hosting the service on a shared or public network.
