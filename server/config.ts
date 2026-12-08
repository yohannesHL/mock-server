import { resolve } from "node:path";

export type AppConfig = {
  host: string;
  port: number;
  baseDomain: string;
  databaseUrl: string;
  testToken?: string;
  nodeEnv: string;
  dataDir: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  const config: AppConfig = {
    host: env.HOST ?? "::",
    port: Number(env.PORT ?? 4310),
    baseDomain: (env.BASE_DOMAIN ?? "mockserver.localhost").toLowerCase(),
    databaseUrl: env.DATABASE_URL ?? `file:${resolve(process.cwd(), "data/mock-server.db")}`,
    testToken: env.MOCK_SERVER_TEST_TOKEN,
    nodeEnv,
    dataDir: resolve(env.DATA_DIR ?? "data"),
  };

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535)
    throw new Error("PORT must be a valid TCP port.");
  if (!/^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|localhost)$/.test(config.baseDomain))
    throw new Error("BASE_DOMAIN must be a DNS hostname without a scheme or port.");
  return config;
}
