# Examples

These examples use a customer support portal: sign-in state, tickets, ticket details, and ticket creation.

## SDK creates the API

[`sdk/create-support-portal.mjs`](sdk/create-support-portal.mjs) creates a custom environment and all four routes through the SDK. It does not use a bundled provider template. The SDK response definitions include generated ticket records, empty-list and outage scenarios, a 404 detail response, and a 201 create response.

```sh
npm run dev
node examples/sdk/create-support-portal.mjs
```

## Portal configuration plus test-runner scenarios

[`playwright/portal-response-scenarios.spec.mjs`](playwright/portal-response-scenarios.spec.mjs) retrieves an environment by the ID shown in the Mock Server portal, updates `GET /api/tickets` for each test, checks the portal UI, and restores the full environment document afterward.

In the Mock Server portal, create a dedicated environment, add `GET /api/tickets`, deploy it, and point the support portal app's API base URL at the shown URL. The bundled provider routes are not assumed to match the app; the SDK changes the response on this app-specific route.

Copy the spec into the portal app repository so it resolves that app's `@playwright/test` and `mock-server/sdk` dependencies. Install Playwright there, start Mock Server and the support portal app with the configured API base URL, then run:

```sh
cp /path/to/mock-server/examples/playwright/portal-response-scenarios.spec.mjs ./tests/e2e/
npm install github:yohannesHL/mock-server
npm install -D @playwright/test
MOCK_SERVER_URL=http://127.0.0.1:4310 \
MOCK_SERVER_ENVIRONMENT_ID='environment-id-from-the-portal' \
PORTAL_URL=http://127.0.0.1:3000 \
npx playwright test ./tests/e2e/portal-response-scenarios.spec.mjs
```

Adjust the UI text assertions in the spec to match the portal app. Playwright runs the two response mutations serially because they share one environment.

## CLI starts a project-local API file

[`cli-project/`](cli-project/) contains a project config and a local Mockoon export for the support portal API. From that directory, start it with a token created in the dashboard:

```sh
MOCK_SERVER_URL=http://127.0.0.1:4310 \
MOCK_SERVER_TOKEN='your-project-token' \
node ../../bin/mock-server.mjs start --project .
```

The CLI prints the Support Portal API URL. The app uses it as its API base URL; the SDK can still update the project's route responses for test scenarios.

After the CLI starts, run `node examples/cli-project/inspect-environment.mjs` from the repository root. It uses the SDK to retrieve the active project environment and prints its ID and API URL. Pass that ID as `MOCK_SERVER_ENVIRONMENT_ID` to the Playwright example; the same test runner can target either a portal-managed or CLI-managed environment.
