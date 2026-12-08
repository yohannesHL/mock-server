import { MockServerClient } from "mock-server/sdk";

const mock = new MockServerClient({
  baseUrl: process.env.MOCK_SERVER_URL ?? "http://127.0.0.1:4310",
});
const environment = (await mock.listEnvironments()).find(
  (item) => item.slug === "support-portal-demo-support",
);
if (!environment) throw new Error("Start the CLI project first; its support environment was not found.");

console.log(JSON.stringify({
  environmentId: environment.id,
  status: environment.status,
  apiUrl: environment.url,
}, null, 2));
