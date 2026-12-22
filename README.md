# nuxt-poppy

Nuxt 4 module (`^4.0.0`) for [Personal Agent Protocol (Poppy 1.0)](https://personalagentprotocol.org/docs/1.0/spec) discovery. It registers Nitro server routes for `/.well-known/poppy.json` and `/.well-known/oauth-protected-resource` (for optional [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728) OAuth metadata) so personal AI agents can find your site, APIs, and OAuth server.

A static `public/.well-known/poppy.json` file almost works, until a preview deploy on `*.vercel.app` or `*.netlify.app` starts advertising itself as `example.com`, or Nuxt's HTML fallback answers `/.well-known/oauth-protected-resource` with `200 text/html` where agents expect a JSON `404`. Checking the `Host` header per request means you need a Nitro server runtime, not static `nuxt generate` hosting.

## Setup

```sh
npx nuxi module add nuxt-poppy
```

Configure your organization in `nuxt.config.ts`:

```ts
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

Requests to `https://example.com/.well-known/poppy.json` return:

```json
{
  "protocol_version": "1.0",
  "organization": {
    "name": "Example Company",
    "domain": "example.com"
  },
  "web": {}
}
```

`web: {}` advertises ordinary signed-out web browsing, and `/.well-known/oauth-protected-resource` returns a `404` until you configure `oauth`. Host matching is exact: `domain: "example.com"` won't match `www.example.com` unless you redirect `www` upstream or list both in `poppy.hosts`.

> **Already serving `/.well-known/oauth-protected-resource`?** Set `poppy.manageOAuthRoute: false` so `nuxt-poppy` leaves that path to your existing handler.

### Testing in local dev

Fetching `http://localhost:3000/.well-known/poppy.json` in dev returns `404` because `localhost` isn't an allowed host (and Poppy requires a dotted hostname or IPv4 address). Bind Nuxt to `127.0.0.1` and pass a one-off `NUXT_POPPY_HOSTS` override:

```sh
NUXT_POPPY_HOSTS='["127.0.0.1:3000"]' npx nuxt dev --host 127.0.0.1 --port 3000
```

```sh
curl -i http://127.0.0.1:3000/.well-known/poppy.json
curl -i http://127.0.0.1:3000/.well-known/oauth-protected-resource
```

Once deployed over HTTPS, you can check your live origin with the [Poppy validator](https://personalagentprotocol.org/kit/company).

## Options

Options go under `poppy` in `nuxt.config.ts` and are validated during `nuxt dev` / `nuxt build`:

```ts
interface ModuleOptions {
  organization: {
    name: string;
    domain: string;      // e.g. "example.com", "shop.example.com", or "shop.example.com:8443" (omit :443)
    logo_uri?: string;   // https:// URL
  };
  hosts?: readonly string[];        // defaults to [organization.domain]
  enabled?: boolean;                // defaults to true
  manageOAuthRoute?: boolean;       // defaults to true
  cacheControl?: string;            // defaults to "public, max-age=3600" on 200s; 404s use "no-store"
  web?: {
    disabled?: boolean;                  // API-only; requires at least one apis entry
    unscoped?: boolean;                  // browser sign-in grants full account access
    browser_session_endpoint?: string;   // https:// base URL without query or fragment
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

## Advertising APIs and OAuth

If your backend exposes OpenAPI or MCP endpoints that accept Poppy's `Poppy-Session` HTTP header, or an OAuth server for signed-in agent access, declare them under `poppy`:

```ts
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

With `oauth` configured, the two routes emit:

```jsonc
// GET /.well-known/oauth-protected-resource -> 200
{
  "resource": "https://example.com",
  "authorization_servers": ["https://auth.example.com"],
  "scopes_supported": ["catalog:search", "poppy:browser-sign-in"]
}

// GET /.well-known/poppy.json -> 200 (auth block)
{
  "auth": {
    "issuer": "https://auth.example.com",
    "scopes": {
      "catalog:search": "Search products via MCP",
      "poppy:browser-sign-in": "Browse signed in with the permissions you approve"
    },
    "scope_hints": {
      "catalog:search": { "changes": "none", "personal_data": false }
    }
  }
}
```

`scopes_supported`, `scopes`, and `scope_hints` are all independent and optional; omit `scopes_supported` if you prefer agents to read the scope list from your OAuth issuer's own server metadata. If you need to pause Poppy agent sign-in (or serve RFC 9728 metadata only for non-Poppy clients), `oauth.disabled: true` keeps `200` issuer discovery live on both routes and adds `"disabled": true` to `auth` in `poppy.json`.

## Multi-domain builds and runtime overrides

When one build serves multiple domains, list all of them in `poppy.hosts`, e.g. `["example.com", "www.example.com", "example.co.uk"]`. Each response sets `organization.domain` and the OAuth `resource` to whichever host matched. Make sure your reverse proxy preserves the original `Host` header, as `X-Forwarded-Host` is ignored.

Only `hosts` and `enabled` are exposed in `runtimeConfig.poppy` for runtime overrides (all other options are fixed at build time):

```sh
export NUXT_POPPY_HOSTS='["shop.example.com"]'

# or disable discovery on a staging deployment:
export NUXT_POPPY_ENABLED=false
```

`NUXT_POPPY_HOSTS` must be a JSON array string. Leave it unset to keep the `nuxt.config.ts` list; a bare hostname or an empty string (`NUXT_POPPY_HOSTS=""`) won't parse as JSON and fails closed with `404`.

### Subpaths and CDN caching

Agents always fetch `/.well-known/...` at the origin root. If your app uses `app.baseURL: "/shop/"`, have your front proxy forward `/.well-known/poppy.json` and `/.well-known/oauth-protected-resource` internally to `/shop/.well-known/...` instead of returning a redirect.

`200` responses include `Vary: Host`, so any CDN caching in front of Nitro must key by `Host` as well as path (and purge both URLs when changing domains or disabling discovery).

## Contributing

Requires Node.js 22 or 24. `@nuxt/module-builder` and Vite currently declare conflicting optional peer ranges, so install with `--legacy-peer-deps`:

```sh
npm ci --legacy-peer-deps
npm run typecheck
npm test
```

## License

[MIT](LICENSE)
