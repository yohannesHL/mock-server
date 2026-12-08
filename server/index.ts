import Fastify, { type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import httpProxy from "http-proxy";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { MockoonRuntime } from "./runtime/manager.js";
import { EnvironmentStore, type EnvironmentRecord } from "./store.js";

const execFile = promisify(execFileCallback);
const config = loadConfig();
const root = process.cwd();
const providerDirectory = resolve(root, "providers");
const environmentCreateSchema = z.object({
  name: z.string().trim().min(2).max(64),
  templateId: z.string().regex(/^[a-z0-9-]+$/).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  provider: z.string().trim().min(2).max(64).optional(),
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,42}[a-z0-9])?$/).optional(),
}).refine((value) => Boolean(value.templateId) !== Boolean(value.data), "Provide either a templateId or a Mockoon environment document.");
const testInstanceSchema = z.object({
  name: z.string().trim().min(2).max(64).optional(),
  templateId: z.string().regex(/^[a-z0-9-]+$/).optional(),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,50}$/).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).refine((value) => value.templateId || value.data, "A templateId or environment document is required.");
const responseRuleSchema = z.object({
  target: z.string().min(1).max(32),
  modifier: z.string().min(1).max(128),
  value: z.string().max(8_000),
  invert: z.boolean().default(false),
  operator: z.string().min(1).max(32),
});
const responseHeadersSchema = z.record(z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/),
  z.string().max(8_000).refine((value) => !/[\r\n]/.test(value), "Header values cannot contain line breaks.")).refine((value) => Object.keys(value).length <= 32);
const mockResponseInputSchema = z.object({
  label: z.string().trim().min(1).max(128).optional(),
  statusCode: z.number().int().min(100).max(599).default(200),
  body: z.string().max(100_000).default("{}"),
  headers: responseHeadersSchema.optional(),
  latency: z.number().int().min(0).max(10_000).default(0),
  rules: z.array(responseRuleSchema).max(32).default([]),
  rulesOperator: z.enum(["AND", "OR"]).default("AND"),
  disableTemplating: z.boolean().default(false),
  fallbackTo404: z.boolean().default(false),
  default: z.boolean().optional(),
});
const routeInputSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]),
  path: z.string().trim().min(1).max(180),
  statusCode: z.number().int().min(100).max(599).default(200),
  body: z.string().max(100_000).default("{}"),
  headers: responseHeadersSchema.optional(),
  latency: z.number().int().min(0).max(10_000).default(0),
  disableTemplating: z.boolean().default(false),
  rules: z.array(responseRuleSchema).max(32).default([]),
  rulesOperator: z.enum(["AND", "OR"]).default("AND"),
  responses: z.array(mockResponseInputSchema).min(1).max(32).optional(),
  documentation: z.string().max(2_000).default(""),
});
const projectCreateSchema = z.object({ name: z.string().trim().min(2).max(64) });
const projectConfigSchema = z.object({
  name: z.string().trim().min(2).max(64),
  environments: z.array(z.object({
    name: z.string().trim().min(2).max(64),
    slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,31}[a-z0-9])?$/).optional(),
    templateId: z.string().regex(/^[a-z0-9-]+$/).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  }).refine((environment) => environment.templateId || environment.data, "Provide a template or environment document.")).min(1).max(32),
}).strict();

type Template = { id: string; name: string; provider: string; description: string; data: Record<string, any> };

const providerNames: Record<string, { name: string; provider: string; description: string }> = {
  "openai": { name: "OpenAI", provider: "OpenAI", description: "Responses API mock with bearer-key auth." },
  "anthropic": { name: "Anthropic", provider: "Anthropic", description: "Messages API mock with API-key auth." },
  "google-ads": { name: "Google Ads", provider: "Google Ads", description: "OAuth, account discovery, and campaign API fixtures." },
  "meta-ads": { name: "Meta Ads", provider: "Meta", description: "Business OAuth and Ads Graph API fixtures." },
  "meta-publishing": { name: "Meta Publishing", provider: "Meta", description: "OAuth, media upload, and publishing API fixtures." },
  "youtube": { name: "YouTube", provider: "YouTube", description: "Google OAuth, channel discovery, uploads, and video status." },
  "tiktok": { name: "TikTok", provider: "TikTok", description: "Login Kit, creator info, and direct-publishing API fixtures." },
  "linkedin": { name: "LinkedIn", provider: "LinkedIn", description: "OAuth, organization access, media upload, and post APIs." },
  "x": { name: "X", provider: "X", description: "OAuth 2.0, media upload, and post API fixtures." },
};

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 44) || "mock-api";
}

function bearerToken(request: FastifyRequest) {
  const value = request.headers.authorization;
  return value?.startsWith("Bearer ") ? value.slice(7).trim() : "";
}

function makeSlug(name: string, existing: Array<{ slug: string }>, maxLength = 44) {
  const base = slugify(name).slice(0, maxLength);
  const used = new Set(existing.map((environment) => environment.slug));
  if (!used.has(base)) return base;
  for (let index = 2; index < 1000; index++) {
    const suffix = `-${index}`;
    const candidate = `${base.slice(0, maxLength - suffix.length)}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base.slice(0, maxLength - 9)}-${randomUUID().slice(0, 8)}`;
}

function regenerateUuids(value: any) {
  const replacements = new Map<string, string>();
  const collect = (item: any) => {
    if (!item || typeof item !== "object") return;
    if (typeof item.uuid === "string") replacements.set(item.uuid, randomUUID());
    for (const child of Object.values(item)) collect(child);
  };
  collect(value);
  const replace = (item: any): any => {
    if (Array.isArray(item)) return item.map(replace);
    if (!item || typeof item !== "object") return typeof item === "string" ? replacements.get(item) ?? item : item;
    return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, replace(child)]));
  };
  return replace(value);
}

async function loadTemplates(): Promise<Map<string, Template>> {
  const output = new Map<string, Template>();
  const files: string[] = [];
  for (const entry of await readdir(providerDirectory, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".json")) files.push(join(providerDirectory, entry.name));
    if (entry.isDirectory()) for (const child of await readdir(join(providerDirectory, entry.name)))
      if (child.endsWith(".json")) files.push(join(providerDirectory, entry.name, child));
  }
  for (const filePath of files) {
    const file = basename(filePath);
    const id = basename(filePath, ".json");
    const metadata = providerNames[id] ?? { name: id, provider: id, description: "Imported Mock Server environment." };
    try {
      const data = JSON.parse(await readFile(filePath, "utf8"));
      output.set(id, { id, ...metadata, data });
    } catch (error) {
      console.warn(`Skipping invalid provider environment ${file}:`, error);
    }
  }
  return output;
}

async function validateEnvironment(data: Record<string, any>, dataDir: string) {
  const localRequire = createRequire(import.meta.url);
  const cliPath = resolve(dirname(localRequire.resolve("@mockoon/cli/package.json")), "bin/run.js");
  const tempPath = join(dataDir, "runtime", `validate-${randomUUID()}.json`);
  await mkdir(join(dataDir, "runtime"), { recursive: true });
  await writeFile(tempPath, JSON.stringify(data));
  try {
    await execFile(process.execPath, [cliPath, "validate", "--data", tempPath], { timeout: 12_000 });
  } finally {
    await rm(tempPath, { force: true });
  }
}

function basicRoute(environment: Record<string, any>, input: z.infer<typeof routeInputSchema>, routeUuid: string = randomUUID()) {
  const templateResponse = environment.routes?.[0]?.responses?.[0] ?? { sendFileAsBody: false, crudKey: "id" };
  const responses = input.responses ?? [{
    label: "Default response", statusCode: input.statusCode, body: input.body, headers: input.headers,
    latency: input.latency, rules: input.rules, rulesOperator: input.rulesOperator,
    disableTemplating: input.disableTemplating, fallbackTo404: false, default: true,
  }];
  const route = {
    uuid: routeUuid, type: "http", documentation: input.documentation, method: input.method.toLowerCase(),
    endpoint: input.path.replace(/^\/+/, "").replace(/\/+$/, ""),
    responses: responses.map((response, index) => ({
      ...structuredClone(templateResponse),
      uuid: randomUUID(), body: response.body, latency: response.latency, statusCode: response.statusCode,
      label: response.label ?? `Response ${index + 1}`,
      headers: Object.entries(response.headers ?? { "Content-Type": "application/json" }).map(([key, value]) => ({ key, value })),
      bodyType: "INLINE", filePath: "", databucketID: "", rules: response.rules,
      rulesOperator: response.rulesOperator, disableTemplating: response.disableTemplating,
      fallbackTo404: response.fallbackTo404, default: response.default ?? (index === responses.length - 1 && response.rules.length === 0), callbacks: [],
    })),
    responseMode: null, streamingMode: null, streamingInterval: 0,
  };
  return route;
}

async function main() {
  const store = await EnvironmentStore.connect(config.databaseUrl);
  const runtime = new MockoonRuntime(store, config);
  const templates = await loadTemplates();
  const app = Fastify({ logger: { level: config.nodeEnv === "test" ? "warn" : "info" }, bodyLimit: 1_000_000 });
  const proxy = httpProxy.createProxyServer({ proxyTimeout: 60_000, timeout: 60_000 });

  app.addHook("onRequest", async (request, reply) => {
    const hostname = (request.headers.host ?? "").split(":")[0].toLowerCase();
    const suffix = `.${config.baseDomain}`;
    if (!hostname.endsWith(suffix)) return;
    const slug = hostname.slice(0, -suffix.length);
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) return;
    const target = await runtime.resolveSlug(slug);
    if (!target) {
      reply.code(404).send({ error: "Mock environment is not deployed", slug });
      return;
    }
    reply.hijack();
    proxy.web(request.raw, reply.raw, {
      target: `http://127.0.0.1:${target.port}`,
      changeOrigin: true,
      xfwd: true,
    });
  });

  proxy.on("error", (_error, _request, response) => {
    const raw = response as import("node:http").ServerResponse;
    if (!raw.headersSent) raw.writeHead(502, { "content-type": "application/json" });
    raw.end(JSON.stringify({ error: "Mock environment is temporarily unavailable" }));
  });

  app.get("/api/health", async () => ({ ok: true, service: "mock-server" }));

  app.get("/api/templates", async () => [...templates.values()].map(({ data, ...template }) => ({ ...template, routeCount: data.routes?.length ?? 0 })));
  app.get("/api/environments", async () => Promise.all((await store.list()).map((environment) => runtime.details(environment))));
  app.get("/api/projects", async () => Promise.all((await store.listProjects()).map(async (project) => ({
    id: project.id, name: project.name, slug: project.slug,
    status: await store.isProjectActive(project.id) ? "active" : "inactive",
    environments: await Promise.all((await store.listProjectEnvironments(project.id)).map((environment) => runtime.details(environment))),
    createdAt: project.createdAt,
  }))));

  app.post<{ Body: unknown }>("/api/projects", async (request, reply) => {
    const parsed = projectCreateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Enter a project name between 2 and 64 characters." });
    const existing = await store.listProjects();
    const token = randomBytes(32).toString("base64url");
    try {
      const project = await store.createProject({ name: parsed.data.name, slug: makeSlug(parsed.data.name, existing, 29), token });
      return reply.code(201).send({ project: { id: project.id, name: project.name, slug: project.slug, status: "inactive", environments: [], createdAt: project.createdAt }, token });
    } catch (error) {
      request.log.warn({ err: error }, "Could not create project");
      return reply.code(409).send({ error: "A project with that name already exists." });
    }
  });

  app.post<{ Params: { id: string } }>("/api/projects/:id/token", async (request, reply) => {
    const project = await store.getProject(request.params.id);
    if (!project) return reply.code(404).send({ error: "Project not found." });
    const token = randomBytes(32).toString("base64url");
    for (const environment of await store.listProjectEnvironments(project.id)) await runtime.stop(environment.id);
    await store.rotateProjectToken(project.id, token);
    return { project: { id: project.id, name: project.name, slug: project.slug, status: "inactive" }, token };
  });

  app.post<{ Body: unknown }>("/api/cli/start", async (request, reply) => {
    const project = await store.getProjectByToken(bearerToken(request));
    if (!project) return reply.code(401).send({ error: "A valid project token is required." });
    const parsed = projectConfigSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "The project config must include a name and at least one valid environment." });
    if (parsed.data.name.toLowerCase() !== project.name.toLowerCase()) return reply.code(403).send({ error: "This token is linked to a different project name." });

    const definitions = parsed.data.environments.map((environment) => {
      const template = environment.templateId ? templates.get(environment.templateId) : undefined;
      return { ...environment, template, source: environment.data ?? template?.data };
    });
    const missingTemplate = definitions.find((definition) => definition.templateId && !definition.template);
    if (missingTemplate) return reply.code(404).send({ error: `Provider template not found: ${missingTemplate.templateId}` });
    if (definitions.some((definition) => !definition.source)) return reply.code(400).send({ error: "Each environment must reference a known template or include a document." });

    const prepared: Array<{ name: string; slug: string; provider: string; data: Record<string, any> }> = [];
    const seenSlugs = new Set<string>();
    for (const definition of definitions) {
      const key = definition.slug ?? slugify(definition.name);
      const slug = `${project.slug}-${key}`.slice(0, 63).replace(/-+$/g, "");
      if (seenSlugs.has(slug)) return reply.code(400).send({ error: `Project config contains duplicate environment URL: ${slug}` });
      seenSlugs.add(slug);
      const existing = await store.getBySlug(slug);
      if (existing && existing.projectId !== project.id) return reply.code(409).send({ error: `Environment URL is already in use: ${slug}` });
      const provider = definition.template?.provider ?? definition.name;
      const source = definition.data ?? (existing?.provider === provider ? existing.data : definition.template?.data);
      if (!source || typeof source !== "object" || Array.isArray(source)) return reply.code(400).send({ error: `No environment data is available for ${definition.name}.` });
      const data = existing && source === existing.data ? structuredClone(source) : regenerateUuids(structuredClone(source));
      data.name = definition.name;
      data.hostname = "127.0.0.1";
      data.port = 0;
      try { await validateEnvironment(data, config.dataDir); }
      catch (error) { return reply.code(422).send({ error: `Mockoon rejected ${definition.name}.`, detail: error instanceof Error ? error.message : "Validation failed" }); }
      prepared.push({ name: definition.name, slug, provider, data });
    }

    try {
      await store.touchProject(project.id);
      const activeIds = new Set<string>();
      const started = [];
      for (const definition of prepared) {
        let environment = await store.getBySlug(definition.slug);
        if (environment) {
          environment = await store.updateProjectEnvironment(environment.id, definition) as EnvironmentRecord;
        } else {
          environment = await store.create({ ...definition, projectId: project.id });
        }
        activeIds.add(environment.id);
        started.push(await runtime.deploy(environment));
      }
      for (const stale of await store.listProjectEnvironments(project.id)) {
        if (activeIds.has(stale.id)) continue;
        await runtime.remove(stale.id);
      }
      await store.touchProject(project.id);
      return { project: { id: project.id, name: project.name, status: "active" }, environments: started };
    } catch (error) {
      for (const environment of await store.listProjectEnvironments(project.id)) await runtime.stop(environment.id);
      await store.stopProject(project.id);
      return reply.code(422).send({ error: error instanceof Error ? error.message : "Could not start the project environments." });
    }
  });

  app.post("/api/cli/heartbeat", async (request, reply) => {
    const project = await store.getProjectByToken(bearerToken(request));
    if (!project) return reply.code(401).send({ error: "A valid project token is required." });
    await store.touchProject(project.id);
    return { project: project.name, status: "active" };
  });

  app.post("/api/cli/stop", async (request, reply) => {
    const project = await store.getProjectByToken(bearerToken(request));
    if (!project) return reply.code(401).send({ error: "A valid project token is required." });
    for (const environment of await store.listProjectEnvironments(project.id)) await runtime.stop(environment.id);
    await store.stopProject(project.id);
    return { project: project.name, status: "inactive" };
  });
  app.post<{ Body: unknown }>("/api/environments", async (request, reply) => {
    const parsed = environmentCreateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Enter a name and provide either a provider template or a Mockoon environment document." });
    const template = parsed.data.templateId ? templates.get(parsed.data.templateId) : undefined;
    if (parsed.data.templateId && !template) return reply.code(404).send({ error: "Provider template not found." });
    const data = regenerateUuids(structuredClone(parsed.data.data ?? template!.data));
    data.name = parsed.data.name;
    data.hostname = "127.0.0.1";
    data.port = 0;
    try { await validateEnvironment(data, config.dataDir); }
    catch (error) { return reply.code(422).send({ error: "Mockoon rejected this environment document.", detail: error instanceof Error ? error.message : "Validation failed" }); }
    const existing = await store.list();
    const environment = await store.create({
      name: parsed.data.name, slug: makeSlug(parsed.data.slug ?? parsed.data.name, existing),
      provider: parsed.data.provider ?? template?.provider ?? "Custom API", data,
    });
    return reply.code(201).send(await runtime.details(environment));
  });

  app.get<{ Params: { id: string } }>("/api/environments/:id", async (request, reply) => {
    const environment = await store.get(request.params.id);
    if (!environment) return reply.code(404).send({ error: "Mock environment not found." });
    return runtime.details(environment);
  });

  app.put<{ Params: { id: string }; Body: { data?: Record<string, any> } }>("/api/environments/:id", async (request, reply) => {
    const current = await store.get(request.params.id);
    if (!current) return reply.code(404).send({ error: "Mock environment not found." });
    const next = request.body?.data;
    if (!next || typeof next !== "object" || Array.isArray(next)) return reply.code(400).send({ error: "A Mockoon environment document is required." });
    try { await validateEnvironment(next, config.dataDir); }
    catch (error) { return reply.code(422).send({ error: "Mockoon rejected this environment document.", detail: error instanceof Error ? error.message : "Validation failed" }); }
    const updated = { ...next, uuid: current.data.uuid, name: current.name, hostname: "127.0.0.1" };
    await store.updateData(current.id, updated);
    const saved = await store.get(current.id);
    if (current.status === "running" && saved) {
      try { await runtime.deploy(saved); }
      catch (error) {
        await store.updateData(current.id, current.data);
        await store.updateStatus(current.id, "running");
        return reply.code(422).send({ error: error instanceof Error ? error.message : "The new runtime did not become ready." });
      }
    }
    return runtime.details((await store.get(current.id))!);
  });

  app.post<{ Params: { id: string } }>("/api/environments/:id/deploy", async (request, reply) => {
    const environment = await store.get(request.params.id);
    if (!environment) return reply.code(404).send({ error: "Mock environment not found." });
    try { return await runtime.deploy(environment); }
    catch (error) { await store.updateStatus(environment.id, "error"); return reply.code(422).send({ error: error instanceof Error ? error.message : "Unable to start the mock environment." }); }
  });

  app.post<{ Params: { id: string } }>("/api/environments/:id/stop", async (request, reply) => {
    const environment = await store.get(request.params.id);
    if (!environment) return reply.code(404).send({ error: "Mock environment not found." });
    await runtime.stop(environment.id);
    return runtime.details((await store.get(environment.id))!);
  });

  app.delete<{ Params: { id: string } }>("/api/environments/:id", async (request, reply) => {
    const environment = await store.get(request.params.id);
    if (!environment) return reply.code(404).send({ error: "Mock environment not found." });
    await runtime.remove(environment.id);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: unknown }>("/api/environments/:id/routes", async (request, reply) => {
    const current = await store.get(request.params.id);
    if (!current) return reply.code(404).send({ error: "Mock environment not found." });
    const parsed = routeInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Enter a valid method, path, response, and delay." });
    const data = structuredClone(current.data);
    const route = basicRoute(data, parsed.data);
    data.routes = [...(data.routes ?? []), route];
    data.rootChildren = [...(data.rootChildren ?? []), { type: "route", uuid: route.uuid }];
    try { await validateEnvironment(data, config.dataDir); }
    catch (error) { return reply.code(422).send({ error: "Mockoon rejected this route configuration.", detail: error instanceof Error ? error.message : "Validation failed" }); }
    await store.updateData(current.id, data);
    const saved = await store.get(current.id);
    if (current.status === "running" && saved) {
      try { await runtime.deploy(saved); }
      catch (error) {
        await store.updateData(current.id, current.data);
        return reply.code(422).send({ error: error instanceof Error ? error.message : "The new route could not be deployed." });
      }
    }
    return reply.code(201).send(await runtime.details((await store.get(current.id))!));
  });

  app.put<{ Params: { id: string; routeId: string }; Body: unknown }>("/api/environments/:id/routes/:routeId", async (request, reply) => {
    const current = await store.get(request.params.id);
    if (!current) return reply.code(404).send({ error: "Mock environment not found." });
    const routeIndex = (current.data.routes ?? []).findIndex((route: Record<string, unknown>) => route.uuid === request.params.routeId);
    if (routeIndex < 0) return reply.code(404).send({ error: "Route not found." });
    const parsed = routeInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Enter a valid method, path, response, and delay." });
    const data = structuredClone(current.data);
    data.routes[routeIndex] = basicRoute(data, parsed.data, request.params.routeId);
    try { await validateEnvironment(data, config.dataDir); }
    catch (error) { return reply.code(422).send({ error: "Mockoon rejected this route configuration.", detail: error instanceof Error ? error.message : "Validation failed" }); }
    await store.updateData(current.id, data);
    const saved = await store.get(current.id);
    if (current.status === "running" && saved) {
      try { await runtime.deploy(saved); }
      catch (error) {
        await store.updateData(current.id, current.data);
        return reply.code(422).send({ error: error instanceof Error ? error.message : "The updated route could not be deployed." });
      }
    }
    return runtime.details((await store.get(current.id))!);
  });

  app.delete<{ Params: { id: string; routeId: string } }>("/api/environments/:id/routes/:routeId", async (request, reply) => {
    const current = await store.get(request.params.id);
    if (!current) return reply.code(404).send({ error: "Mock environment not found." });
    const data = structuredClone(current.data);
    data.routes = (data.routes ?? []).filter((route: Record<string, unknown>) => route.uuid !== request.params.routeId);
    data.rootChildren = (data.rootChildren ?? []).filter((child: Record<string, unknown>) => child.uuid !== request.params.routeId);
    if (data.routes.length === current.data.routes?.length) return reply.code(404).send({ error: "Route not found." });
    await store.updateData(current.id, data);
    const saved = await store.get(current.id);
    if (current.status === "running" && saved) {
      try { await runtime.deploy(saved); }
      catch (error) {
        await store.updateData(current.id, current.data);
        return reply.code(422).send({ error: error instanceof Error ? error.message : "The route could not be removed." });
      }
    }
    return reply.code(204).send();
  });

  app.post<{ Body: unknown; Headers: { "x-mock-server-test-token"?: string } }>("/api/test/instances", async (request, reply) => {
    if (config.nodeEnv !== "test" || !config.testToken || request.headers["x-mock-server-test-token"] !== config.testToken)
      return reply.code(404).send();
    const parsed = testInstanceSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Provide a valid template or environment document." });
    const template = parsed.data.templateId ? templates.get(parsed.data.templateId) : undefined;
    if (parsed.data.templateId && !template) return reply.code(404).send({ error: "Provider template not found." });
    const name = parsed.data.name?.trim().slice(0, 64) || `${template?.name ?? "Imported"} test`;
    const data = regenerateUuids(structuredClone(parsed.data.data ?? template!.data));
    data.name = name;
    data.hostname = "127.0.0.1";
    data.port = 0;
    try { await validateEnvironment(data, config.dataDir); }
    catch (error) { return reply.code(422).send({ error: "Mock Server rejected this environment document.", detail: error instanceof Error ? error.message : "Validation failed" }); }
    const environment = await store.create({
      name, slug: parsed.data.slug ?? `${slugify(parsed.data.templateId ?? name)}-${randomUUID().slice(0, 8)}`,
      provider: template?.provider ?? "Imported test fixture", data, testInstance: true,
    });
    try { return reply.code(201).send(await runtime.deploy(environment)); }
    catch (error) { await runtime.remove(environment.id); return reply.code(422).send({ error: error instanceof Error ? error.message : "Unable to start test environment." }); }
  });

  app.delete<{ Params: { id: string }; Headers: { "x-mock-server-test-token"?: string } }>("/api/test/instances/:id", async (request, reply) => {
    if (config.nodeEnv !== "test" || !config.testToken || request.headers["x-mock-server-test-token"] !== config.testToken)
      return reply.code(404).send();
    const environment = await store.get(request.params.id);
    if (!environment?.testInstance) return reply.code(404).send();
    await runtime.remove(environment.id);
    return reply.code(204).send();
  });

  const staticRoot = resolve(root, "web/dist");
  if (await stat(staticRoot).then(() => true, () => false)) {
    await app.register(fastifyStatic, { root: staticRoot, prefix: "/" });
  }

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);
    if (!reply.sent) reply.code(500).send({ error: "The request could not be completed." });
  });

  await runtime.restore();
  await app.listen({ host: config.host, port: config.port });
  const projectMonitor = setInterval(() => {
    void runtime.stopInactiveProjects().catch((error) => app.log.error(error, "Could not stop disconnected project runtimes"));
  }, 5000);
  projectMonitor.unref();
  app.log.info(`Mock Server is listening on ${config.host}:${config.port}; runtime URLs use *.${config.baseDomain}`);

  const shutdown = async () => {
    clearInterval(projectMonitor);
    await runtime.shutdown();
    await app.close();
    await store.close();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void main().catch((error) => { console.error(error); process.exit(1); });
