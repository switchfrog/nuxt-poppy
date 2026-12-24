# nuxt-poppy

Nuxt 4 module (`^4.0.0`) for [Personal Agent Protocol (Poppy 1.0)](https://personalagentprotocol.org/docs/1.0/spec) discovery. Registers Nitro server routes for `/.well-known/poppy.json` and `/.well-known/oauth-protected-resource` (optional [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728) OAuth metadata) so personal AI agents can find your site, APIs, and OAuth server.

Why a server module instead of `public/.well-known/poppy.json`? Static files make `*.vercel.app` and `*.netlify.app` preview builds claim to be your production domain, while Nuxt's SPA/HTML fallback answers `/.well-known/oauth-protected-resource` with `200 text/html` where agents expect a JSON `404`. Checking `Host` per request requires a Nitro server runtime rather than static `nuxt generate` hosting.

## Setup

```sh
npx nuxi module add nuxt-poppy
```

Configure your organization under `poppy` in `nuxt.config.ts`:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["nuxt-poppy"],
  poppy: {
    organization: {
      name: "Example Company",
      domain: "example.com",
    },
  },
});
```

Do not also install `nitro-poppy` in a Nuxt project—`nuxt-poppy` already registers the Nitro server handlers for both `/.well-known/` routes (`nitro-poppy` is for standalone Nitro apps without Nuxt). If your Nuxt app already has its own `/.well-known/oauth-protected-resource` handler, set `poppy.manageOAuthRoute: false`.

Requests to `https://example.com/.well-known/poppy.json` return:

```json
{
  "protocol_version": "1.0",
  "organization": { "name": "Example Company", "domain": "example.com" },
  "web": {}
}
```

`web: {}` advertises ordinary signed-out browsing, and `/.well-known/oauth-protected-resource` returns a JSON `404` until `oauth` is configured. Host matching is exact: `domain: "example.com"` does not match `www.example.com` unless you redirect `www` upstream or list both in `poppy.hosts`.

### Testing in local dev

Opening `http://localhost:3000/.well-known/poppy.json` returns `404` because `localhost` isn't in `hosts` (and Poppy requires a dotted hostname or IPv4 address). Bind Nuxt to `127.0.0.1` with a one-off `NUXT_POPPY_HOSTS` override:

```sh
NUXT_POPPY_HOSTS='["127.0.0.1:3000"]' npx nuxt dev --host 127.0.0.1 --port 3000
```

```sh
curl -i http://127.0.0.1:3000/.well-known/poppy.json
curl -i http://127.0.0.1:3000/.well-known/oauth-protected-resource
```

Once deployed over HTTPS, test your live origin with the [Poppy validator](https://personalagentprotocol.org/kit/company).

## Advertising APIs and OAuth

Declare OpenAPI or MCP endpoints that accept Poppy's `Poppy-Session` header, plus your OAuth authorization server if you support signed-in agent access:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["nuxt-poppy"],
  poppy: {
    organization: {
      name: "Example Company",
      domain: "example.com",
      logo_uri: "https://example.com/logo.png",
    },
    web: {
      browser_session_endpoint: "https://example.com/poppy/browser-session",
    },
    apis: [
      {
        type: "openapi",
        url: "https://api.example.com/openapi.json",
        description: "Orders and returns",
      },
      {
        type: "mcp",
        url: "https://mcp.example.com/mcp",
        description: "Catalog search",
      },
    ],
    oauth: {
      issuer: "https://auth.example.com",
      scopes_supported: ["catalog:search", "poppy:browser-sign-in"],
      scopes: {
        "catalog:search": "Search products via MCP",
        "poppy:browser-sign-in": "Browse signed in with the permissions you approve",
      },
      scope_hints: {
        "catalog:search": { changes: "none", personal_data: false },
      },
    },
  },
});
```

With `oauth` set, `/.well-known/oauth-protected-resource` returns `200` with `resource: "https://<matched-host>"`, `authorization_servers: [oauth.issuer]`, and optional `scopes_supported` (omit `scopes_supported` if agents should read supported scopes from your OAuth issuer's server metadata). `/.well-known/poppy.json` adds `auth: { issuer, scopes, scope_hints }`.

Setting `oauth.disabled: true` keeps `200` issuer discovery live on both routes and adds `"disabled": true` to `auth` in `poppy.json` so agents don't offer sign-in (omit scope fields while sign-in is disabled).

## Options

Options go under `poppy` in `nuxt.config.ts` and are validated during `nuxt dev` and `nuxt build`:

```ts
interface ModuleOptions {
  organization: {
    name: string;
    domain: string;      // e.g. "example.com" or "shop.example.com:8443" (omit :443)
    logo_uri?: string;   // https:// URL
  };
  hosts?: readonly string[];        // defaults to [organization.domain]
  enabled?: boolean;                // defaults to true
  manageOAuthRoute?: boolean;       // defaults to true
  cacheControl?: string;            // defaults to "public, max-age=3600" on 200s; errors send "no-store"
  web?: {
    disabled?: boolean;                  // API-only; requires at least one apis entry
    unscoped?: boolean;                  // browser sign-in grants full account access
    browser_session_endpoint?: string;   // https:// base URL without trailing slash, query, or fragment
  };
  apis?: Array<{
    type: "openapi" | "mcp";
    url: string;
    description: string;
  }>;
  oauth?: {
    issuer: string;
    disabled?: boolean;
    scopes_supported?: readonly string[]; // emitted in /.well-known/oauth-protected-resource
    scopes?: Record<string, string>;      // emitted under auth.scopes in /.well-known/poppy.json
    scope_hints?: Record<string, {        // emitted under auth.scope_hints in /.well-known/poppy.json
      changes: "none" | "reversible" | "irreversible";
      personal_data: boolean;
    }>;
  };
}
```

## Multi-domain builds and runtime overrides

When one build serves multiple domains, list all of them in `poppy.hosts` (e.g. `["example.com", "www.example.com", "example.co.uk"]`). Each response sets `organization.domain` and the OAuth `resource` to whichever host matched. Keep the original `Host` header intact at your reverse proxy (`X-Forwarded-Host` is ignored).

Only `hosts` and `enabled` are exposed in `runtimeConfig.poppy` for runtime overrides:

```sh
export NUXT_POPPY_HOSTS='["shop.example.com"]'

# or disable discovery on a staging deployment:
export NUXT_POPPY_ENABLED=false
```

`NUXT_POPPY_HOSTS` must be a JSON array string. Leave it unset to keep your `nuxt.config.ts` hosts; a bare hostname or empty string (`NUXT_POPPY_HOSTS=""`) logs a warning and fails closed with `404`.

### Subpaths and CDN caching

Agents always fetch `/.well-known/...` at the origin root. If your app uses `app.baseURL: "/shop/"`, have your front proxy rewrite `/.well-known/poppy.json` and `/.well-known/oauth-protected-resource` internally to `/shop/.well-known/...` instead of returning a redirect.

`200` responses send `Vary: Host`, so any CDN in front of Nitro must include `Host` in its cache key and purge both URLs when changing domains or disabling discovery.

## Contributing

Use Node.js 22.18+ or 24 and the same install flags as CI:

```sh
npm ci --legacy-peer-deps --ignore-scripts
npm run typecheck
npm test
```

## License

[MIT](LICENSE)
