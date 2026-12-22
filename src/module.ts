import {
  addServerHandler,
  addServerTemplate,
  createResolver,
  defineNuxtModule,
  extendRouteRules,
  useLogger,
} from "@nuxt/kit";
import type { NuxtModule } from "@nuxt/schema";
import { defaults, organizationHint, parse, parseRuntime } from "./options";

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

const metadata = "/.well-known/oauth-protected-resource";

const poppy: NuxtModule<ModuleOptions> = defineNuxtModule<ModuleOptions>({
  meta: { name: "nuxt-poppy", configKey: "poppy", compatibility: { nuxt: "^4.0.0" } },
  defaults,
  setup(input, nuxt) {
    const logger = useLogger("nuxt-poppy");
    if (nuxt.options._prepare && !input.organization) {
      logger.warn(organizationHint);
      return;
    }
    const { enabled, hosts, manageOAuthRoute, ...config } = parse(input);
    const runtime = parseRuntime(nuxt.options.runtimeConfig.poppy ?? {});
    nuxt.options.runtimeConfig.poppy = {
      enabled: runtime.enabled ?? enabled,
      hosts: runtime.hosts ?? hosts ?? [config.organization.domain],
    };

    addServerTemplate({
      filename: "#nuxt-poppy/config",
      getContents: () => `export default JSON.parse(${JSON.stringify(JSON.stringify(config))})`,
    });
    const { resolve } = createResolver(import.meta.url);
    const base = nuxt.options.app.baseURL.replace(/\/$/, "");
    if (base) logger.warn(`Proxy /.well-known/ to ${base}/.well-known/ at the origin root.`);
    function addRoute(route: string, handler: string) {
      extendRouteRules(route, { prerender: false, cache: false, isr: false }, { override: true });
      if (base) extendRouteRules(base + route, { prerender: false }, { override: true });
      addServerHandler({ route, handler });
    }
    addRoute("/.well-known/poppy.json", resolve("./runtime/poppy"));
    if (manageOAuthRoute) {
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

export default poppy;
