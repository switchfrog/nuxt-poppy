import { expect, it } from "vitest";
import { parse } from "../src/options";

const organization = { name: "Example", domain: "example.test" };

it("explains the required organization even when disabled", () => {
  expect(() => parse({ enabled: false })).toThrow(
    "Set poppy.organization.name and poppy.organization.domain",
  );
});

it.each([
  [{ organization: { name: "Example" } }, "organization.domain"],
  [{ organization: { ...organization, name: " " } }, "organization.name"],
  [
    { organization: { ...organization, logo_uri: "http://example.test/logo" } },
    "organization.logo_uri",
  ],
  [{ protocol_version: "0.4" }, "protocol_version"],
  [{ web: { unscoped: true } }, "web.unscoped"],
  [{ web: { disabled: true } }, "web.disabled"],
  [{ web: { browser_session_endpoint: "/join" } }, "web.browser_session_endpoint"],
  [{ web: { browser_session_endpoint: "https://bad..test/join" } }, "web.browser_session_endpoint"],
  [{ apis: [{ type: "openapi", url: "https://", description: "Catalog" }] }, "apis.0.url"],
  [{ oauth: { issuer: "https://auth.example.test?x=1" } }, "oauth.issuer"],
  [{ oauth: { issuer: "https://auth.test:443" } }, "oauth.issuer"],
  [{ oauth: { issuer: "https://@auth.test" } }, "oauth.issuer"],
  [{ oauth: { issuer: "https://auth.test/a\x00" } }, "oauth.issuer"],
  [{ oauth: { issuer: "https://auth.test/a\x7f" } }, "oauth.issuer"],
  [
    { web: { browser_session_endpoint: "https://example.test/join?x" } },
    "web.browser_session_endpoint",
  ],
  [
    { web: { browser_session_endpoint: "https://example.test/join#x" } },
    "web.browser_session_endpoint",
  ],
  [{ hosts: [] }, "hosts"],
  [{ oauth: { issuer: "https://auth.test", scopes: { "bad scope": "Read" } } }, "oauth.scopes"],
  [
    { oauth: { issuer: "https://auth.test", scope_hints: { read: { changes: "none" } } } },
    "oauth.scope_hints",
  ],
  [
    { oauth: { issuer: "https://auth.example.test", scopes_supported: ["bad scope"] } },
    "oauth.scopes_supported.0",
  ],
  [{ cacheControl: "public\r\nx-header: hidden" }, "cacheControl"],
] as const)("explains invalid discovery options: %j", (input, field) => {
  expect(() => parse({ organization, ...input })).toThrow(`poppy.${field}`);
});

it.each([
  "*.test",
  "https://example.test",
  "a..test",
  "-bad.test",
  "localhost",
  "999.999.999.999",
  "127.0.0.999",
  "0177.0.0.1",
  "1.2",
  "a.test:65536",
  "a.test/",
])("rejects host %s", (value) => {
  expect(() => parse({ organization, hosts: [value] })).toThrow("poppy.hosts.0");
});

it("accepts signed-out API access instead of browser access", () => {
  const apis = [{ type: "mcp", url: "https://shop.test/mcp", description: "Product search" }];
  expect(parse({ organization, web: { disabled: true }, apis }).apis).toEqual(apis);
});
