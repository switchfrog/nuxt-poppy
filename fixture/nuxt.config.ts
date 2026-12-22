import { fileURLToPath } from "node:url";
import { defineNuxtConfig } from "nuxt/config";
import type { ModuleOptions } from "../src/module";

declare module "@nuxt/schema" {
  interface NuxtConfig {
    poppy?: ModuleOptions;
  }
}

const appOwnsMetadata = process.env.TEST_APP_METADATA === "true";
const browser = process.env.TEST_BROWSER;

export default defineNuxtConfig({
  modules: ["nuxt-poppy"],
  compatibilityDate: "2026-12-21",
  ssr: false,
  devtools: { enabled: false },
  telemetry: false,
  routeRules: { "/**": { isr: 180 } },
  serverHandlers:
    appOwnsMetadata || process.env.TEST_COLLISION
      ? [
          {
            route: "/.well-known/oauth-protected-resource",
            method: "get",
            handler: fileURLToPath(new URL("./metadata.ts", import.meta.url)),
          },
        ]
      : [],
  nitro: {
    prerender: {
      routes: ["/", "/.well-known/poppy.json", "/.well-known/oauth-protected-resource"],
    },
  },
  poppy: {
    manageOAuthRoute: !appOwnsMetadata,
    organization: { name: "Example", domain: "example.test" },
    web: browser ? { unscoped: true, browser_session_endpoint: browser } : undefined,
    oauth: process.env.TEST_ISSUER
      ? {
          issuer: process.env.TEST_ISSUER,
          scopes_supported: browser ? [] : ["orders:read"],
          scopes: browser
            ? { "poppy:browser-sign-in": "Use all features of your account on this website" }
            : undefined,
          scope_hints: browser
            ? { "poppy:browser-sign-in": { changes: "irreversible", personal_data: true } }
            : undefined,
        }
      : undefined,
  },
});
