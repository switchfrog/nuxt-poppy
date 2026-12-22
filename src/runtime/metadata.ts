import config from "#nuxt-poppy/config";
import { discovery } from "./discovery";

const { oauth } = config;
export default discovery(
  (domain) =>
    oauth && {
      resource: `https://${domain}`,
      authorization_servers: [oauth.issuer],
      scopes_supported: oauth.scopes_supported,
    },
);
