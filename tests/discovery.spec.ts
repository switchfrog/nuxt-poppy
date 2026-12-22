import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { get } from "node:http";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const fixture = fileURLToPath(new URL("../fixture/", import.meta.url));
const cli = fileURLToPath(import.meta.resolve("@nuxt/cli/cli"));

function build(env: Record<string, string> = {}, preset = "node-server") {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [cli, "build", "--preset", preset],
    {
      cwd: fixture,
      env: { ...process.env, ...env },
      encoding: "utf8",
    },
  );
  expect(status, stdout + stderr).toBe(0);
  return stdout + stderr;
}

async function start(env: NodeJS.ProcessEnv = {}) {
  const child = spawn(process.execPath, [".output/server/index.mjs"], {
    cwd: fixture,
    env: { ...process.env, NITRO_HOST: "127.0.0.1", NITRO_PORT: "0", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stderr.on("data", (chunk) => {
    logs += chunk;
  });
  for await (const line of createInterface({ input: child.stdout })) {
    const url = line.match(/Listening on (http:\/\/\S+)/)?.[1];
    if (!url) continue;
    return {
      logs: () => logs,
      close: () => {
        child.kill();
      },
      async request(path: string, host = "example.test", method = "GET") {
        const [res] = await once(
          get(`${url}/.well-known/${path}`, {
            method,
            headers: { host, accept: "text/html", "x-forwarded-host": "example.test" },
          }),
          "response",
        );
        return new Response(res, { status: res.statusCode, headers: res.headers });
      },
    };
  }
  throw new Error(`Nitro exited before listening: ${logs}`);
}

it("serves guest discovery only on the configured host, without prerendering or SPA fallbacks", async ({
  onTestFinished,
}) => {
  build();
  expect(existsSync(`${fixture}.output/public/.well-known/poppy.json`)).toBe(false);
  const { close, request } = await start();
  onTestFinished(close);
  const response = await request("poppy.json", "EXAMPLE.TEST:443");
  expect(response.status).toBe(200);
  expect(response.headers.get("vary")).toContain("Host");
  expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
  expect(await response.json()).toEqual({
    protocol_version: "1.0",
    organization: { name: "Example", domain: "example.test" },
    web: {},
  });
  expect((await request("poppy.json", "preview.example.test")).status).toBe(404);
  expect((await request("poppy.json", "preview.example.test", "HEAD")).status).toBe(404);
  const head = await request("poppy.json", "example.test", "HEAD");
  expect(head.status).toBe(200);
  expect(head.headers.get("content-type")).toBe(response.headers.get("content-type"));
  const metadata = await request("oauth-protected-resource");
  expect(metadata.status).toBe(404);
  expect(metadata.headers.get("vary")).toContain("Host");
  expect(metadata.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await metadata.json()).toEqual({ statusCode: 404 });
  for (const path of ["poppy.json", "oauth-protected-resource"]) {
    for (const method of ["POST", "PUT", "OPTIONS"]) {
      const rejected = await request(path, "example.test", method);
      expect(rejected.status).toBe(405);
      expect(rejected.headers.get("allow")).toBe("GET, HEAD");
      expect(rejected.headers.get("cache-control")).toBe("no-store");
      expect(await rejected.json()).toEqual({ statusCode: 405 });
    }
  }
}, 120_000);

it("keeps both documents bound to the runtime host and honors the deployment switch", async ({
  onTestFinished,
}) => {
  const issuer = "https://auth.example.test";
  build({ TEST_ISSUER: issuer });
  const host = "shop.test:3443";
  const { close, request } = await start({
    NUXT_POPPY_HOSTS: JSON.stringify([host, "shop.test:8443"]),
  });
  onTestFinished(close);
  expect((await request("oauth-protected-resource")).status).toBe(404);
  for (const path of ["poppy.json", "oauth-protected-resource"]) {
    expect((await request(path, "shop.test:8443")).status).toBe(200);
    expect((await request(path, "shop.test:8443:443")).status).toBe(404);
  }
  expect(await (await request("poppy.json", host)).json()).toMatchObject({
    organization: { domain: host },
    auth: { issuer },
  });
  const metadata = await request("oauth-protected-resource", host);
  expect(metadata.status).toBe(200);
  expect(metadata.headers.get("vary")).toContain("Host");
  expect(await metadata.json()).toEqual({
    resource: `https://${host}`,
    authorization_servers: [issuer],
    scopes_supported: ["orders:read"],
  });
  const disabled = await start({ NUXT_POPPY_ENABLED: "false" });
  onTestFinished(disabled.close);
  expect((await disabled.request("poppy.json")).status).toBe(404);
  expect((await disabled.request("oauth-protected-resource")).status).toBe(404);
  for (const env of [{ NUXT_POPPY_ENABLED: "1" }, { NUXT_POPPY_HOSTS: "example.test" }]) {
    const malformed = await start(env);
    onTestFinished(malformed.close);
    expect((await malformed.request("poppy.json")).status).toBe(404);
    expect((await malformed.request("oauth-protected-resource")).status).toBe(404);
    expect(malformed.logs().match(/NUXT_POPPY_HOSTS/g)).toHaveLength(1);
  }
}, 120_000);

it("publishes browser permissions in auth without an empty protected-resource scope list", async ({
  onTestFinished,
}) => {
  const issuer = "https://auth.example.test";
  const endpoint = "https://example.test/join";
  build({ TEST_BROWSER: endpoint, TEST_ISSUER: issuer });
  const { close, request } = await start();
  onTestFinished(close);
  expect(await (await request("poppy.json")).json()).toMatchObject({
    web: { unscoped: true, browser_session_endpoint: endpoint },
    auth: {
      issuer,
      scopes: { "poppy:browser-sign-in": "Use all features of your account on this website" },
      scope_hints: { "poppy:browser-sign-in": { changes: "irreversible", personal_data: true } },
    },
  });
  expect(await (await request("oauth-protected-resource")).json()).toEqual({
    resource: "https://example.test",
    authorization_servers: [issuer],
  });
}, 120_000);

it("warns when the app also registers the managed OAuth route", () => {
  expect(build({ TEST_COLLISION: "true", NUXT_APP_BASE_URL: "/shop/" })).toContain(
    "manageOAuthRoute: false",
  );
}, 120_000);

it("keeps catch-all Netlify ISR off both managed discovery routes", async () => {
  build({ TEST_ISSUER: "https://auth.example.test" }, "netlify");
  const { default: handle } = await import(
    `${fixture}.netlify/functions-internal/server/server.mjs`
  );
  const request = (host: string, path: string) =>
    handle(new Request(`https://${host}/${path}`, { headers: { host } }));
  const header = "netlify-cdn-cache-control";
  expect((await request("example.test", "")).headers.get(header)).toContain("max-age=180");
  for (const path of ["poppy.json", "oauth-protected-resource"]) {
    for (const host of ["example.test", "preview.test"]) {
      const response = await request(host, `.well-known/${path}`);
      expect(response.status).toBe(host === "example.test" ? 200 : 404);
      expect(response.headers.has(header)).toBe(false);
    }
  }
}, 120_000);

it("leaves existing protected resource metadata to the app when opted out", async ({
  onTestFinished,
}) => {
  build({ TEST_APP_METADATA: "true" });
  const { close, request } = await start();
  onTestFinished(close);
  expect(await (await request("oauth-protected-resource")).json()).toMatchObject({
    resource_name: "App-owned resource",
  });
}, 120_000);
