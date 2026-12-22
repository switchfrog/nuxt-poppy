const domain =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?::[1-9]\d{0,4})?$/i;

export type Authority = string & { readonly __authority: unique symbol };

export function isHost(value: unknown): value is Authority {
  if (typeof value !== "string" || !domain.test(value)) return false;
  const [name, port] = value.split(":");
  if (name.length > 253 || (port && (Number(port) > 65535 || port === "443"))) return false;
  if (!/^[\d.]+$/.test(name)) return true;
  const octets = name.split(".");
  return octets.length === 4 && octets.every((part) => +part <= 255 && String(+part) === part);
}
