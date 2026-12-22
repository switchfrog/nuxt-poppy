import {
  appendResponseHeader,
  defineEventHandler,
  getRequestHost,
  setResponseHeader,
  setResponseHeaders,
  setResponseStatus,
} from "h3";
import { useRuntimeConfig } from "nitropack/runtime";
import type { NitroRuntimeConfig } from "nitropack/types";
import config from "#nuxt-poppy/config";
import type { ModuleRuntimeConfig } from "../module";
import { isHost, type Authority } from "./host";

let warned = false;

function matchedHost(poppy: ModuleRuntimeConfig["poppy"], domain: string) {
  if (typeof poppy?.enabled === "boolean" && Array.isArray(poppy.hosts) && poppy.hosts.length) {
    let matched: Authority | undefined;
    for (const host of poppy.hosts) {
      if (!isHost(host)) return warnInvalidDeployment();
      if (host.toLowerCase() === domain) matched = domain as Authority;
    }
    return poppy.enabled ? matched : undefined;
  }
  return warnInvalidDeployment();
}

function warnInvalidDeployment(): undefined {
  if (!warned) {
    console.warn(
      "[nuxt-poppy] Expected NUXT_POPPY_ENABLED=true or false and NUXT_POPPY_HOSTS as a non-empty JSON array of dotted hosts without :443. Discovery disabled.",
    );
    warned = true;
  }
}

export function discovery(document: (domain: Authority) => object | undefined) {
  return defineEventHandler((event) => {
    appendResponseHeader(event, "vary", "Host");
    setResponseHeaders(event, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
    });
    if (event.method !== "GET" && event.method !== "HEAD") {
      setResponseStatus(event, 405);
      setResponseHeader(event, "allow", "GET, HEAD");
      return { statusCode: 405 };
    }
    const { poppy } = useRuntimeConfig<NitroRuntimeConfig & ModuleRuntimeConfig>(event);
    const domain = matchedHost(
      poppy,
      getRequestHost(event)
        .toLowerCase()
        .replace(/^([^:]+):443$/, "$1"),
    );
    const body = domain && document(domain);
    if (!body) {
      setResponseStatus(event, 404);
      return { statusCode: 404 };
    }
    setResponseHeader(event, "cache-control", config.cacheControl);
    return body;
  });
}
