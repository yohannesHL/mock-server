# Mock Server

Mock Server gives your end-to-end tests a stable, fully controlled stand-in for the APIs your app depends on. It serves Mockoon-based mock environments at fixed URLs, so tests run against predictable responses instead of live services. That means no flaky network calls, shared test data or rate limits, and no need for the real backend to be up. Define routes in the dashboard, create them from your test setup with the SDK, or start project-local Mockoon files from the CLI. The same mocks also let you build features while the real API is unfinished or unreachable.

![Mock Server dashboard showing a support portal API](docs/images/dashboard.png)

Create endpoints in the dashboard, configure them with the SDK, or run project-local Mockoon files with the CLI. The SDK can also switch responses to match each test scenario.

![Support Portal API endpoints in the Mock Server dashboard](docs/images/environment.png)

## Run locally

Requirements: Node.js `>=24 <27` and npm.

```sh
git clone https://github.com/yohannesHL/mock-server.git
cd mock-server
npm install
cp .env.example .env
npm run dev
```

Open <http://127.0.0.1:5173> to manage environments. Bundled provider environments are starting documents; the SDK configures the routes your app actually calls.

## Use the SDK

Install the package in your app with `npm install github:yohannesHL/mock-server`, then create and call a mock:

```js
import { MockServerClient } from "mock-server/sdk";

const mock = new MockServerClient({ baseUrl: "http://127.0.0.1:4310" });
const api = await mock.createEnvironment({
  name: "Support Portal API",
  routes: [{ method: "GET", path: "/api/tickets", body: JSON.stringify([{ id: "ticket-1", subject: "Cannot sign in", status: "open" }]) }],
});
const deployed = await mock.deploy(api.id);
const tickets = await fetch(`${deployed.url}/api/tickets`).then((response) => response.json());
```

More working examples are in [`examples/`](examples/README.md). To generate an environment for another API, give your agent this prompt:

> Create a complete Mockoon API environment definition for [public or private API name], using https://github.com/yohannesHL/mock-server for context. Return only the full importable JSON document.

The complete guides and API reference are in [`docs/`](docs/README.md).
