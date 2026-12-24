import {
  addServerHandler,
  addServerTemplate,
  createResolver,
  defineNuxtModule,
  extendRouteRules,
  useLogger,
} from "@nuxt/kit";
import type { NuxtModule } from "@nuxt/schema";
import { discoveryPath, metadataPath as metadata, parseOptions } from "poppy-core";
import { defaults, organizationHint, parse } from "./options";

export interface ScopeHint {
  changes: "none" | "reversible" | "irreversible";
  personal_data: boolean;
}

export interface ModuleOptions {
  /** Public company name, domain and optional HTTPS logo. */
  organization: { name: string; domain: string; logo_uri?: string };
  /** Browser access. Defaults to ordinary signed-out browsing. */
  web?: {
    /** Request API-only access. Requires an API and no browser session endpoint. */
    disabled?: boolean;
    /** Browser sign-in grants full account access. Requires browser_session_endpoint. */
    unscoped?: boolean;
    /** HTTPS base URL for joining a browser to a session. */
    browser_session_endpoint?: string;
  };
  /** OpenAPI descriptions and MCP endpoints that accept Poppy-Session. */
  apis?: { type: "openapi" | "mcp"; url: string; description: string }[];
  /** Existing authorization server. Omit for issuerless guest discovery. */
  oauth?: {
    issuer: string;
    /** Keep the issuer as the company identity without offering agent sign-in. */
    disabled?: boolean;
    /** Scopes advertised in OAuth protected resource metadata. */
    scopes_supported?: readonly string[];
    /** Human-readable descriptions published as auth.scopes. */
    scopes?: Record<string, string>;
    /** Data access and side effects published as auth.scope_hints. */
    scope_hints?: Record<string, ScopeHint>;
  };
  /** Exact hosts, including non-default ports. Defaults to [organization.domain]. */
  hosts?: readonly string[];
  /** Set false if your app already serves OAuth protected resource metadata. */
  manageOAuthRoute?: boolean;
  /** Cache-Control for successful responses. Defaults to public, max-age=3600. */
  cacheControl?: string;
  /** Set false to return 404 on all managed routes. Defaults to true. */
  enabled?: boolean;
}

export interface ModuleRuntimeConfig {
  poppy: Required<Pick<ModuleOptions, "hosts" | "enabled">>;
}

declare module "@nuxt/schema" {
  interface RuntimeConfig extends ModuleRuntimeConfig {}
}

const poppy: NuxtModule<ModuleOptions> = defineNuxtModule<ModuleOptions>({
  meta: { name: "nuxt-poppy", configKey: "poppy", compatibility: { nuxt: "^4.0.0" } },
  defaults,
  setup(input, nuxt) {
    const logger = useLogger("nuxt-poppy");
    if (nuxt.options._prepare && !input.organization) {
      logger.warn(organizationHint);
      return;
    }
    const { config, cacheControl } = parse({ ...input });
    const runtime: Partial<ModuleRuntimeConfig["poppy"]> = nuxt.options.runtimeConfig.poppy ?? {};
    if (
      typeof runtime !== "object" ||
      Array.isArray(runtime) ||
      Object.keys(runtime).some((key) => key !== "hosts" && key !== "enabled")
    )
      throw new TypeError("[nuxt-poppy] runtimeConfig.poppy accepts only hosts and enabled");
    const { enabled, hosts } = Object.keys(runtime).length
      ? parseOptions({
          organization: input.organization,
          enabled: config.enabled,
          hosts: config.hosts,
          ...runtime,
        })
      : config;
    nuxt.options.runtimeConfig.poppy = {
      enabled,
      hosts: [...hosts],
    };

    addServerTemplate({
      filename: "#nuxt-poppy/config",
      getContents: () =>
        `export default JSON.parse(${JSON.stringify(JSON.stringify({ config, cacheControl }))})`,
    });
    const { resolve } = createResolver(import.meta.url);
    const base = nuxt.options.app.baseURL.replace(/\/$/, "");
    if (base) logger.warn(`Proxy /.well-known/ to ${base}/.well-known/ at the origin root.`);
    function addRoute(route: string, handler: string) {
      extendRouteRules(route, { prerender: false, cache: false, isr: false }, { override: true });
      if (base) extendRouteRules(base + route, { prerender: false }, { override: true });
      addServerHandler({ route, handler });
    }
    addRoute(discoveryPath, resolve("./runtime/poppy"));
    if (config.manageOAuthRoute) {
      const handler = resolve("./runtime/metadata");
      nuxt.hook("nitro:init", (nitro) => {
        if (
          [...nitro.scannedHandlers, ...nitro.options.handlers].some(
            (entry) => entry.route === metadata && entry.handler !== handler,
          )
        ) {
          logger.warn(
            `Your app already serves ${metadata}. Set poppy.manageOAuthRoute: false to keep your handler.`,
          );
        }
      });
      addRoute(metadata, handler);
    }
  },
});

const install: NuxtModule<ModuleOptions> = (options, nuxt) => {
  // Nuxt's defaults merger silently drops null, turning web: null into guest discovery.
  const configured = nuxt && "poppy" in nuxt.options ? nuxt.options.poppy : undefined;
  for (const source of [options, configured]) {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (value === null) throw new TypeError(`[nuxt-poppy] poppy.${key}: unexpected null`);
    }
  }
  return poppy(options, nuxt);
};

export default Object.assign(install, poppy);
