import config from "#nuxt-poppy/config";
import { discovery } from "./discovery";

const { organization, web, apis, oauth } = config;
const auth = oauth && {
  issuer: oauth.issuer,
  disabled: oauth.disabled,
  scopes: oauth.scopes,
  scope_hints: oauth.scope_hints,
};

export default discovery((domain) => ({
  protocol_version: "1.0",
  organization: { ...organization, domain },
  web,
  apis,
  auth,
}));
