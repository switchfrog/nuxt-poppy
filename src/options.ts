import type { ModuleOptions, ScopeHint } from "./module";
import { isHost } from "./runtime/host";

export const organizationHint =
  "Set poppy.organization.name and poppy.organization.domain in nuxt.config.ts before starting Nuxt.";

export const defaults = {
  enabled: true,
  manageOAuthRoute: true,
  cacheControl: "public, max-age=3600",
};

function invalid(path: string, message: string): never {
  throw new Error(`[nuxt-poppy] ${path}: ${message}`);
}

function object(value: unknown, path: string, keys?: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid(path, "Expected an object");
  if (keys) {
    const allowed = keys.split(" ");
    for (const key of Object.keys(value))
      if (!allowed.includes(key)) invalid(`${path}.${key}`, "Unknown option");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, path: string) {
  if (typeof value !== "string" || !value.trim()) invalid(path, "Expected non-empty text");
  return value.trim();
}

function flag(value: unknown, path: string) {
  if (value !== undefined && typeof value !== "boolean") invalid(path, "Expected true or false");
  return value;
}

function host(value: unknown, path: string) {
  if (!isHost(value)) invalid(path, "Expected a dotted host, optionally with a non-443 port");
  return value;
}

function https(value: unknown, path: string, base = false) {
  if (
    typeof value !== "string" ||
    /[\p{Cc}\s\\]/u.test(value) ||
    !isHost(/^https:\/\/([^/?#]+)/.exec(value)?.[1]) ||
    !URL.canParse(value)
  )
    invalid(path, "Expected an absolute HTTPS URL without credentials or :443");
  if (base && /[?#]/.test(value)) invalid(path, "Remove the query or fragment");
  return value;
}

function list<T>(value: unknown, path: string, item: (value: unknown, path: string) => T) {
  if (value === undefined) return;
  if (!Array.isArray(value)) invalid(path, "Expected an array");
  return Array.from(value, (entry, i) => item(entry, `${path}.${i}`));
}

function scope(value: unknown, path: string) {
  if (typeof value !== "string" || !/^[\x21\x23-\x5b\x5d-\x7e]+$/.test(value))
    invalid(path, "Expected an OAuth scope token");
  return value;
}

function scopeMap<T>(value: unknown, path: string, item: (value: unknown, path: string) => T) {
  if (value === undefined) return;
  return Object.fromEntries(
    Object.entries(object(value, path)).map(([key, entry]) => [
      scope(key, path),
      item(entry, `${path}.${key}`),
    ]),
  );
}

function hint(value: unknown, path: string): ScopeHint {
  const { changes, personal_data } = object(value, path, "changes personal_data");
  if (changes !== "none" && changes !== "reversible" && changes !== "irreversible")
    invalid(`${path}.changes`, "Expected none, reversible or irreversible");
  if (typeof personal_data !== "boolean")
    invalid(`${path}.personal_data`, "Expected true or false");
  return { changes, personal_data };
}

function oauth(value: unknown) {
  if (value === undefined) return;
  const auth = object(value, "poppy.oauth", "issuer disabled scopes_supported scopes scope_hints");
  const scopes = list(auth.scopes_supported, "poppy.oauth.scopes_supported", scope);
  return {
    issuer: https(auth.issuer, "poppy.oauth.issuer", true),
    disabled: flag(auth.disabled, "poppy.oauth.disabled"),
    scopes: scopeMap(auth.scopes, "poppy.oauth.scopes", text),
    scope_hints: scopeMap(auth.scope_hints, "poppy.oauth.scope_hints", hint),
    scopes_supported: scopes?.length ? scopes : undefined,
  };
}

function deployment(input: Record<string, unknown>, path: string) {
  const hosts = list(input.hosts, `${path}.hosts`, host);
  if (hosts?.length === 0) invalid(`${path}.hosts`, "List at least one host or set enabled: false");
  return { enabled: flag(input.enabled, `${path}.enabled`), hosts };
}

export function parseRuntime(value: unknown) {
  const path = "runtimeConfig.poppy";
  return deployment(object(value, path, "enabled hosts"), path);
}

export function parse(input: unknown) {
  const options = object(
    input,
    "poppy",
    "enabled hosts manageOAuthRoute organization web apis oauth cacheControl protocol_version",
  );
  if (options.protocol_version !== undefined && options.protocol_version !== "1.0")
    invalid("poppy.protocol_version", "Only Poppy 1.0 is supported");
  if (!options.organization) invalid("poppy.organization", organizationHint);
  const org = object(options.organization, "poppy.organization", "name domain logo_uri");
  const { web: inputWeb = {}, cacheControl = defaults.cacheControl } = options;
  const web = object(inputWeb, "poppy.web", "disabled unscoped browser_session_endpoint");
  const endpoint = web.browser_session_endpoint;
  const apis = list(options.apis, "poppy.apis", (value, path) => {
    const { type, url, description } = object(value, path, "type url description");
    if (type !== "openapi" && type !== "mcp") invalid(`${path}.type`, "Expected openapi or mcp");
    return {
      type,
      url: https(url, `${path}.url`),
      description: text(description, `${path}.description`),
    } as const;
  });
  if (web.disabled && (endpoint !== undefined || !apis?.length))
    invalid(
      "poppy.web.disabled",
      "List an API and remove browser_session_endpoint when disabling web access",
    );
  if (web.unscoped && !endpoint)
    invalid("poppy.web.unscoped", "Set web.browser_session_endpoint first");
  if (typeof cacheControl !== "string" || !cacheControl.trim() || !/^[ -~]+$/.test(cacheControl))
    invalid("poppy.cacheControl", "Expected a single ASCII header value");
  const { enabled, hosts } = deployment(options, "poppy");
  return {
    enabled: enabled ?? defaults.enabled,
    hosts,
    manageOAuthRoute:
      flag(options.manageOAuthRoute, "poppy.manageOAuthRoute") ?? defaults.manageOAuthRoute,
    cacheControl,
    organization: {
      name: text(org.name, "poppy.organization.name"),
      domain: host(org.domain, "poppy.organization.domain"),
      logo_uri:
        org.logo_uri === undefined ? undefined : https(org.logo_uri, "poppy.organization.logo_uri"),
    },
    web: {
      disabled: flag(web.disabled, "poppy.web.disabled"),
      unscoped: flag(web.unscoped, "poppy.web.unscoped"),
      browser_session_endpoint:
        endpoint === undefined
          ? undefined
          : https(endpoint, "poppy.web.browser_session_endpoint", true),
    },
    apis,
    oauth: oauth(options.oauth),
  } satisfies ModuleOptions;
}
