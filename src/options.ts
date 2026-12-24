import { parseOptions, PoppyConfigError } from "poppy-core";

export const organizationHint =
  "Set poppy.organization.name and poppy.organization.domain in nuxt.config.ts before starting Nuxt.";

export const defaults = {
  enabled: true,
  manageOAuthRoute: true,
  cacheControl: "public, max-age=3600",
};

export function parse(input: Record<string, unknown>) {
  if (!input.organization) throw new TypeError(`[nuxt-poppy] ${organizationHint}`);
  const { cacheControl = defaults.cacheControl, ...options } = input;
  if (typeof cacheControl !== "string" || !cacheControl.trim() || !/^[ -~]+$/.test(cacheControl))
    throw new TypeError("[nuxt-poppy] poppy.cacheControl: expected a single ASCII header value");
  try {
    const { manageOAuthRoute = defaults.manageOAuthRoute } = options;
    const config = parseOptions(
      { ...options, manageOAuthRoute },
      { rootOnly: true, allowPausedScopes: true },
    );
    return { config, cacheControl, apis: config.document.apis };
  } catch (error) {
    if (!(error instanceof PoppyConfigError)) throw error;
    throw new TypeError(`[nuxt-poppy] poppy.${error.message.replace(/\[(\d+)\]/g, ".$1")}`);
  }
}
