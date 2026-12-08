import { randomUUID } from "node:crypto";

export class MockServerError extends Error {
  constructor(message, { status, payload } = {}) {
    super(message);
    this.name = "MockServerError";
    this.status = status;
    this.payload = payload;
  }
}

export class MockServerClient {
  constructor({ baseUrl, fetch: fetchImplementation = globalThis.fetch } = {}) {
    if (typeof baseUrl !== "string" || !baseUrl.trim()) throw new TypeError("MockServerClient requires a baseUrl.");
    const parsedUrl = new URL(baseUrl);
    if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new TypeError("baseUrl must use HTTP or HTTPS.");
    if (typeof fetchImplementation !== "function") throw new TypeError("A fetch implementation is required.");
    this.baseUrl = parsedUrl.toString().replace(/\/+$/, "");
    this.fetch = fetchImplementation;
  }

  async listTemplates() {
    return this.#request("/api/templates");
  }

  async listEnvironments() {
    return this.#request("/api/environments");
  }

  async createEnvironment(environment) {
    const { routes, ...definition } = environment;
    const payload = { ...definition };
    if (Array.isArray(routes) && !payload.templateId && !payload.data) {
      payload.data = emptyEnvironmentData(payload.name);
    }
    const created = await this.#request("/api/environments", { method: "POST", body: payload });
    if (!Array.isArray(routes) || routes.length === 0) return created;
    try {
      for (const route of routes) await this.addRoute(created.id, route);
      return await this.getEnvironment(created.id);
    } catch (error) {
      await this.deleteEnvironment(created.id).catch(() => {});
      throw error;
    }
  }

  async getEnvironment(environmentId) {
    return this.#request(this.#environmentPath(environmentId));
  }

  async updateEnvironment(environmentId, data) {
    return this.#request(this.#environmentPath(environmentId), { method: "PUT", body: { data } });
  }

  async addRoute(environmentId, route) {
    const environment = await this.#request(`${this.#environmentPath(environmentId)}/routes`, { method: "POST", body: route });
    return this.#findRoute(environment, route);
  }

  async updateRoute(environmentId, routeId, route) {
    const environment = await this.#request(`${this.#environmentPath(environmentId)}/routes/${encodeURIComponent(routeId)}`, {
      method: "PUT",
      body: route,
    });
    const updatedRoute = environment.data?.routes?.find((item) => item.uuid === routeId);
    if (!updatedRoute) throw new MockServerError("The server updated the route but did not return it.");
    return updatedRoute;
  }

  async deleteRoute(environmentId, routeId) {
    await this.#request(`${this.#environmentPath(environmentId)}/routes/${encodeURIComponent(routeId)}`, { method: "DELETE" });
  }

  async deploy(environmentId) {
    return this.#request(`${this.#environmentPath(environmentId)}/deploy`, { method: "POST" });
  }

  async stop(environmentId) {
    return this.#request(`${this.#environmentPath(environmentId)}/stop`, { method: "POST" });
  }

  async deleteEnvironment(environmentId) {
    await this.#request(this.#environmentPath(environmentId), { method: "DELETE" });
  }

  #environmentPath(environmentId) {
    if (typeof environmentId !== "string" || !environmentId) throw new TypeError("environmentId is required.");
    return `/api/environments/${encodeURIComponent(environmentId)}`;
  }

  #findRoute(environment, route) {
    const method = route.method.toLowerCase();
    const endpoint = route.path.replace(/^\/+/, "").replace(/\/+$/, "");
    const createdRoute = environment.data?.routes?.find((item) => item.method === method && item.endpoint === endpoint);
    if (!createdRoute) throw new MockServerError("The server added the route but did not return it.");
    return createdRoute;
  }

  async #request(path, { method = "GET", body } = {}) {
    const headers = new Headers();
    const init = { method, headers };
    if (body !== undefined) {
      headers.set("content-type", "application/json");
      init.body = JSON.stringify(body);
    }
    const response = await this.fetch(new URL(path, `${this.baseUrl}/`), init);
    if (response.status === 204) {
      if (!response.ok) throw new MockServerError(`Mock Server request failed (${response.status}).`, { status: response.status });
      return undefined;
    }
    const payload = await response.json().catch(() => undefined);
    if (!response.ok) {
      throw new MockServerError(payload?.error ?? `Mock Server request failed (${response.status}).`, {
        status: response.status,
        payload,
      });
    }
    return payload;
  }
}

function emptyEnvironmentData(name) {
  return {
    uuid: randomUUID(),
    lastMigration: 33,
    name,
    endpointPrefix: "",
    latency: 0,
    port: 0,
    hostname: "127.0.0.1",
    folders: [],
    routes: [],
    rootChildren: [],
    proxyMode: false,
    proxyHost: "",
    proxyRemovePrefix: false,
    tlsOptions: {
      enabled: false,
      type: "CERT",
      pfxPath: "",
      certPath: "",
      keyPath: "",
      caPath: "",
      passphrase: "",
    },
    cors: false,
    headers: [],
    proxyReqHeaders: [],
    proxyResHeaders: [],
    data: [],
    callbacks: [],
  };
}
