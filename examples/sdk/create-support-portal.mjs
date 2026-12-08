import { readFile } from "node:fs/promises";
import { MockServerClient } from "mock-server/sdk";

const mock = new MockServerClient({
  baseUrl: process.env.MOCK_SERVER_URL ?? "http://127.0.0.1:4310",
});
const ticketsBody = await readFile(new URL("./support-portal-tickets.hbs", import.meta.url), "utf8");
const suffix = Date.now().toString(36);

// No bundled provider template is used: the SDK creates the environment and every route.
const environment = await mock.createEnvironment({
  name: "Support Portal API",
  slug: `support-portal-${suffix}`,
  provider: "Support Portal",
  routes: [
    {
      method: "GET",
      path: "/api/session",
      statusCode: 200,
      body: JSON.stringify({ user: { id: "agent-42", name: "Taylor Morgan", role: "customer" } }),
      headers: { "Content-Type": "application/json" },
    },
    {
      method: "GET",
      path: "/api/tickets",
      responses: [
        {
          label: "Empty ticket list",
          statusCode: 200,
          body: "[]",
          rules: [{ target: "header", modifier: "x-portal-scenario", value: "empty", operator: "equals" }],
        },
        {
          label: "Ticket service unavailable",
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
          headers: { "Content-Type": "application/json" },
          latency: 40,
          disableTemplating: false,
          default: true,
        },
      ],
    },
    {
      method: "GET",
      path: "/api/tickets/:id",
      statusCode: 200,
      body: String.raw`{"id":"{{urlParam 'id'}}","subject":"Support request from {{faker 'person.firstName'}}","status":"open"}`,
      disableTemplating: false,
      headers: { "Content-Type": "application/json" },
    },
    {
      method: "POST",
      path: "/api/tickets",
      statusCode: 201,
      body: String.raw`{"id":"{{faker 'string.uuid'}}","subject":"Support request from {{faker 'person.firstName'}}","status":"open"}`,
      disableTemplating: false,
      headers: { "Content-Type": "application/json" },
    },
  ],
});

const deployed = await mock.deploy(environment.id);
console.log(`Support Portal API: ${deployed.url}`);
console.log(`Mock Server environment ID: ${environment.id}`);

const tickets = await fetch(`${deployed.url}/api/tickets`).then((response) => response.json());
console.log(`GET /api/tickets returned ${tickets.length} generated tickets`);

const empty = await fetch(`${deployed.url}/api/tickets`, {
  headers: { "x-portal-scenario": "empty" },
});
console.log(`Empty-list scenario returned ${empty.status}: ${await empty.text()}`);
