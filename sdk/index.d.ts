export type MockoonEnvironmentData = Record<string, unknown> & {
  uuid?: string;
  name?: string;
  hostname?: string;
  port?: number;
  routes?: MockoonRoute[];
};

export type MockoonEnvironment = {
  id: string;
  name: string;
  slug: string;
  provider: string;
  status: "stopped" | "running" | "error";
  url: string;
  internalPort?: number;
  data: MockoonEnvironmentData;
};

export type MockoonRoute = {
  uuid: string;
  method: string;
  endpoint: string;
  documentation?: string;
  responses: Array<Record<string, unknown>>;
};

export type MockResponseRule = {
  target: string;
  modifier: string;
  value: string;
  operator: string;
  invert?: boolean;
};

export type MockResponseInput = {
  label?: string;
  statusCode?: number;
  body?: string;
  headers?: Record<string, string>;
  latency?: number;
  rules?: MockResponseRule[];
  rulesOperator?: "AND" | "OR";
  disableTemplating?: boolean;
  fallbackTo404?: boolean;
  default?: boolean;
};

export type MockRouteInput = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD";
  path: string;
  statusCode?: number;
  body?: string;
  headers?: Record<string, string>;
  latency?: number;
  disableTemplating?: boolean;
  rules?: MockResponseRule[];
  rulesOperator?: "AND" | "OR";
  responses?: MockResponseInput[];
  documentation?: string;
};

export type CreateEnvironmentInput = {
  name: string;
  templateId?: string;
  data?: MockoonEnvironmentData;
  provider?: string;
  slug?: string;
  routes?: MockRouteInput[];
};

export class MockServerError extends Error {
  status?: number;
  payload?: unknown;
}

export class MockServerClient {
  constructor(options: { baseUrl: string; fetch?: typeof fetch });
  listTemplates(): Promise<Array<{ id: string; name: string; provider: string; description: string; routeCount: number }>>;
  listEnvironments(): Promise<MockoonEnvironment[]>;
  createEnvironment(input: CreateEnvironmentInput): Promise<MockoonEnvironment>;
  getEnvironment(environmentId: string): Promise<MockoonEnvironment>;
  updateEnvironment(environmentId: string, data: MockoonEnvironmentData): Promise<MockoonEnvironment>;
  addRoute(environmentId: string, route: MockRouteInput): Promise<MockoonRoute>;
  updateRoute(environmentId: string, routeId: string, route: MockRouteInput): Promise<MockoonRoute>;
  deleteRoute(environmentId: string, routeId: string): Promise<void>;
  deploy(environmentId: string): Promise<MockoonEnvironment>;
  stop(environmentId: string): Promise<MockoonEnvironment>;
  deleteEnvironment(environmentId: string): Promise<void>;
}
