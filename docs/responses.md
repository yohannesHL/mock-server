# Response templates

Mock Server stores Mockoon environments. A route can return generated data, select different responses from request rules, set status and headers, and simulate latency. The SDK creates and modifies these routes. Bundled provider environments are starting documents; use the SDK to adapt endpoints to the app under test.

The runnable support portal examples are [`examples/sdk/create-support-portal.mjs`](../examples/sdk/create-support-portal.mjs) and [`examples/playwright/portal-response-scenarios.spec.mjs`](../examples/playwright/portal-response-scenarios.spec.mjs).

## Generate realistic response bodies

Response `body` is a string. Mockoon evaluates Handlebars helpers unless `disableTemplating` is `true`. For a portal ticket list, a template can return three realistic records:

```handlebars
[
  {{#repeat 3}}
    {
      "id": "{{faker 'string.uuid'}}",
      "subject": "Support request from {{faker 'person.firstName'}}",
      "status": "open",
      "createdAt": "{{faker 'date.past'}}"
    }
  {{/repeat}}
]
```

`repeat` inserts commas between block results. The [`Faker helper reference`](https://mockoon.com/docs/latest/templating/fakerjs-helpers/) lists Faker helpers. The [`Mockoon templating reference`](https://mockoon.com/docs/latest/templating/mockoon-helpers/) covers `repeat`, `urlParam`, and other helpers.

Use a route parameter for a detail endpoint:

```handlebars
{"id":"{{urlParam 'id'}}","subject":"Support request from {{faker 'person.firstName'}}","status":"open"}
```

## Configure response scenarios

Pass several response definitions to `updateRoute()`. Put conditional responses first and mark the fallback with `default: true`:

The example assumes `mock`, `environment`, `ticketsRoute`, and `ticketsBody` are set up as in [`create-support-portal.mjs`](../examples/sdk/create-support-portal.mjs).

```js
await mock.updateRoute(environment.id, ticketsRoute.uuid, {
  method: "GET",
  path: "/api/tickets",
  responses: [
    {
      label: "Empty state",
      statusCode: 200,
      body: "[]",
      rules: [{ target: "header", modifier: "x-portal-scenario", value: "empty", operator: "equals" }],
    },
    {
      label: "Service unavailable",
      statusCode: 503,
      body: JSON.stringify({ error: { code: "TICKETS_UNAVAILABLE", message: "Tickets are temporarily unavailable." } }),
      headers: { "Content-Type": "application/json", "Retry-After": "5" },
      latency: 200,
      rules: [{ target: "header", modifier: "x-portal-scenario", value: "unavailable", operator: "equals" }],
    },
    {
      label: "Generated tickets",
      statusCode: 200,
      body: ticketsBody,
      disableTemplating: false,
      default: true,
    },
  ],
});
```

Rules can match request headers and query parameters. Each rule has `target`, `modifier`, `value`, and `operator`; `invert` is optional. Set `rulesOperator` to `AND` or `OR` when a response has multiple rules. Mockoon validates a route update before saving it and redeploys a running environment.

## Test-runner orchestration

A test runner can retrieve the portal-configured environment, replace one route with the response for the current test, then open the portal app. For example, the Playwright example sets `GET /api/tickets` to `[]` to verify the empty state and to `503` to verify the error state. It runs scenarios serially and restores the original response after the suite.

## Route response fields

Route input accepts:

- `method`, `path`, and optional `documentation`.
- `body`, `statusCode`, `headers`, and `latency` for one response.
- `responses` for multiple outcome definitions on the same route.
- `rules` and `rulesOperator` for request matching.
- `disableTemplating`; it defaults to `false`, enabling Mockoon helpers in bodies.

`headers` is a string-to-string object. Use a full Mockoon environment document for features outside the SDK route shape, such as callbacks or data buckets. See the [SDK guide](sdk.md).
