import { expect, test } from "@playwright/test";
import { MockServerClient } from "mock-server/sdk";

const mock = new MockServerClient({
  baseUrl: process.env.MOCK_SERVER_URL ?? "http://127.0.0.1:4310",
});
const environmentId = process.env.MOCK_SERVER_ENVIRONMENT_ID;
const portalUrl = process.env.PORTAL_URL;
if (!environmentId) throw new Error("Set MOCK_SERVER_ENVIRONMENT_ID to the Support Portal environment configured in the dashboard.");
if (!portalUrl) throw new Error("Set PORTAL_URL to the running support portal app.");

const scenarios = [
  {
    name: "renders the empty tickets state",
    expectedText: "No tickets yet",
    response: {
      label: "Empty ticket list",
      statusCode: 200,
      body: "[]",
      headers: { "Content-Type": "application/json" },
      default: true,
    },
  },
  {
    name: "renders the tickets service error state",
    expectedText: "Tickets are temporarily unavailable",
    response: {
      label: "Ticket service unavailable",
      statusCode: 503,
      body: JSON.stringify({ error: { code: "TICKETS_UNAVAILABLE", message: "Tickets are temporarily unavailable." } }),
      headers: { "Content-Type": "application/json", "Retry-After": "5" },
      latency: 100,
      default: true,
    },
  },
];

test.describe("support portal response scenarios", () => {
  test.describe.configure({ mode: "serial" });
  let routeId;
  let originalEnvironmentData;

  test.beforeAll(async () => {
    const environment = await mock.getEnvironment(environmentId);
    const route = environment.data.routes?.find(
      (item) => item.method === "get" && item.endpoint === "api/tickets",
    );
    if (!route) throw new Error("The configured portal environment needs a GET /api/tickets route.");
    routeId = route.uuid;
    originalEnvironmentData = structuredClone(environment.data);
  });

  test.afterAll(async () => {
    if (originalEnvironmentData) await mock.updateEnvironment(environmentId, originalEnvironmentData);
  });

  for (const scenario of scenarios) {
    test(scenario.name, async ({ page }) => {
      await mock.updateRoute(environmentId, routeId, {
        method: "GET",
        path: "/api/tickets",
        responses: [scenario.response],
      });
      const environment = await mock.getEnvironment(environmentId);
      if (environment.status !== "running") await mock.deploy(environmentId);

      await page.goto(portalUrl);
      await expect(page.getByText(scenario.expectedText, { exact: false })).toBeVisible();
    });
  }
});
