import {
  appendResponseHeader,
  defineEventHandler,
  getRequestHost,
  setResponseHeaders,
  setResponseStatus,
} from "h3";
import { useRuntimeConfig } from "nitropack/runtime";
import type { NitroRuntimeConfig } from "nitropack/types";
import { createResponder, parseOptions } from "poppy-core";
import settings from "#nuxt-poppy/config";
import type { ModuleRuntimeConfig } from "../module";

const { config, cacheControl } = settings;
const organization = { ...config.organization, domain: config.hosts[0] };
const defaults = createResponder({ ...config, enabled: true });
let warned = false;

function deployment(poppy: ModuleRuntimeConfig["poppy"]) {
  try {
    if (typeof poppy?.enabled === "boolean" && Array.isArray(poppy.hosts)) {
      if (!poppy.enabled) return;
      if (
        poppy.hosts.length === config.hosts.length &&
        poppy.hosts.every((host, i) => host === config.hosts[i])
      )
        return defaults;
      const { resources } = parseOptions({ organization, hosts: poppy.hosts });
      return createResponder({ ...config, enabled: true, resources });
    }
  } catch {
    // Malformed runtime overrides must never fall back to build-time hosts.
  }
  if (!warned) {
    console.warn(
      "[nuxt-poppy] Expected NUXT_POPPY_ENABLED=true or false and NUXT_POPPY_HOSTS as a non-empty JSON array of dotted hosts without :443. Discovery disabled.",
    );
    warned = true;
  }
}

export function discovery(path: string) {
  return defineEventHandler((event) => {
    const { poppy } = useRuntimeConfig<NitroRuntimeConfig & ModuleRuntimeConfig>(event);
    const response = deployment(poppy)?.respond({
      path,
      method: event.method,
      host: getRequestHost(event),
    });
    const status =
      event.method === "GET" || event.method === "HEAD" ? (response?.status ?? 404) : 405;
    appendResponseHeader(event, "vary", "Host");
    setResponseHeaders(event, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": status === 200 ? cacheControl : "no-store",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      ...(status === 405 && { allow: "GET, HEAD" }),
    });
    setResponseStatus(event, status);
    // h3 converts a null body to 204 before handling HEAD.
    return status === 200 ? (response?.body ?? "") : { statusCode: status };
  });
}
