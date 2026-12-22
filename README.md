# nuxt-poppy

Let AI agents discover your Nuxt 4 website and APIs through the [Personal Agent Protocol (Poppy 1.0)](https://personalagentprotocol.org/docs/1.0/spec). Requires a Nitro server, not a static-only export.

## Quick setup

```sh
npx nuxi module add nuxt-poppy
```

The command registers the module. Add your organization in `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  modules: ["nuxt-poppy"],
  poppy: {
    organization: { name: "Example Company", domain: "example.com" },
  },
});
```

Check locally with the exact host and port you'll open. If port 3000 is taken, change it in both places:

```sh
NUXT_POPPY_HOSTS='["127.0.0.1:3000"]' npx nuxt dev --host 127.0.0.1 --port 3000
```

- [poppy.json](http://127.0.0.1:3000/.well-known/poppy.json) → **200** JSON advertising signed-out browsing (`web: {}`).
- [oauth-protected-resource](http://127.0.0.1:3000/.well-known/oauth-protected-resource) → **404** JSON without an issuer, **200** with `oauth` configured.

Deploy over HTTPS for live checks with the [official validator](https://personalagentprotocol.org/kit/company). The module adds no browser code, tracking, or sign-in flow.

```sh
curl -i https://example.com/.well-known/poppy.json
```

**Already serving `/.well-known/oauth-protected-resource`?** Set `poppy.manageOAuthRoute: false` to leave that route and its access policy entirely to your app. Otherwise the module registers its own handler, even without an issuer. If you set `oauth.issuer`, make sure your existing metadata lists it in `authorization_servers`.

## Options

| Option under `poppy` | Type | Default |
| --- | --- | --- |
| `organization` | `{ name: string; domain: string; logo_uri?: string }` | Required, even when disabled |
| `enabled` | `boolean` | `true` |
| `hosts` | `string[]` | `[organization.domain]` |
| `manageOAuthRoute` | `boolean` | `true` |
| `web` | `{ disabled?: boolean; unscoped?: boolean; browser_session_endpoint?: string }` | `{}` |
| `apis` | `Array<{ type: "openapi" \| "mcp"; url: string; description: string }>` | Omitted |
| `oauth` | [Issuer, scopes and optional hints](#apis-and-oauth) | Omitted |
| `cacheControl` | `string` | `"public, max-age=3600"` |

## Hosts and deployments

Only `organization.domain` answers by default. Preview hosts get a 404 on both routes. To publish on multiple domains, set `poppy.hosts` to an exact list like `["example.com", "example.co.uk"]`. Each document names the matched host, including a non-default port. No wildcards, schemes, paths or `:443`. Preserve the original `Host` header at your proxy; `X-Forwarded-Host` is ignored.

Both public URLs must be at the origin root. If `app.baseURL` is `/shop/`, internally proxy the two `/.well-known/` URLs to `/shop/.well-known/` on Nitro. Don't redirect agents to the prefixed paths.

`runtimeConfig.poppy` can override `enabled` and `hosts`. Deployment environment variables take precedence without rebuilding. For example, to serve only a shop domain:

```sh
export NUXT_POPPY_HOSTS='["shop.example.com"]'
```

To disable all managed routes, set `NUXT_POPPY_ENABLED=false` explicitly. Nitro treats `null` and `undefined` as absent and keeps the configured value. If Nitro supplies an invalid host list or a non-boolean switch, the module warns once and returns 404. Other options are fixed at build time.

## APIs and OAuth

Add only capabilities your site already implements. For example, inside `poppy`:

```ts
organization: {
  name: "Example Company",
  domain: "example.com",
  logo_uri: "https://example.com/logo.png",
},
web: { browser_session_endpoint: "https://example.com/poppy/browser-session" },
apis: [
  { type: "openapi", url: "https://api.example.com/openapi.json", description: "Orders and returns" },
  { type: "mcp", url: "https://mcp.example.com/mcp", description: "Product search" },
],
oauth: {
  issuer: "https://auth.example.com",
  scopes_supported: ["orders:read", "poppy:browser-sign-in"],
  scopes: {
    "orders:read": "Read your orders",
    "poppy:browser-sign-in": "Use the website signed in with the access you approve",
  },
  scope_hints: { "orders:read": { changes: "none", personal_data: true } },
},
```

- APIs must accept `Poppy-Session`. They can work without OAuth. Set `web.disabled: true` to request API-only access instead of browser join.
- For browser join, use a clean HTTPS path without a query or fragment. Agents append `/authorize` to that base. If the website grants full account access on sign-in, set `web.unscoped: true` and describe `poppy:browser-sign-in` accordingly, e.g. “See and do everything your account can do on this website.”
- `oauth.scopes` and `oauth.scope_hints` appear under `auth` in `poppy.json`. Hints describe `changes` (`none`, `reversible` or `irreversible`) and `personal_data` (boolean). An empty `scopes_supported` is omitted, so agents can use your issuer's list instead.
- `oauth` sets `auth.issuer` in `poppy.json` and publishes [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728) metadata at `/.well-known/oauth-protected-resource`. The module derives `resource` from the matched host and lists the issuer in `authorization_servers`. Your issuer's own metadata must list each `https://<host>` in `protected_resources`, without a trailing slash.
- Set `oauth.disabled: true` to keep the issuer identity without offering sign-in. Omit `oauth` entirely if you have no issuer. Never put secrets in discovery options.

## Workers and caching

Use `nitro: { preset: "cloudflare_module" }` for Cloudflare Workers. Managed routes accept GET and HEAD, send `Vary: Host`, and opt out of prerendering, Nitro caching and ISR. Don't put static files or a catch-all redirect in front of them. Key CDN caches by hostname and path, and purge them when changing identities or disabling discovery.

## Troubleshooting

- **404 on `poppy.json`:** Check `enabled` and the incoming `Host`, including the actual dev port. Use `127.0.0.1`, not `localhost`, for the local check. Pass `NUXT_POPPY_HOSTS` as a JSON array, not a single hostname.
- **404 on OAuth discovery only:** Expected without `oauth`. If `manageOAuthRoute` is false, check your own handler.
- **429 during discovery:** Check your CDN and `nuxt-security` rate limiter. Review the limits on these two paths; a 429 doesn't mean there's no issuer.

## Development

Use a current Node 22 or 24 release and run `npm ci --legacy-peer-deps --ignore-scripts`, then `npm run typecheck && npm test`. The Nuxt module builder and Vite have conflicting optional peer ranges. Tests build a real Nitro fixture and check HTTP behavior and Netlify caching.

[MIT License](LICENSE)
