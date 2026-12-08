# Mock Server

Mock Server helps developers build features faster and reduce calls to live APIs. Use predictable mock responses during feature development and end-to-end testing.

![Mock Server dashboard](docs/images/dashboard.png)

It runs Mockoon environments behind stable API URLs. Create routes in the dashboard, manage them with the SDK, or start project-local Mockoon files with the CLI.

![Mock API route editor](docs/images/environment.png)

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
