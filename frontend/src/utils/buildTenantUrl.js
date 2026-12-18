import { BASE_DOMAIN } from "./getSubdomain.js";

// Builds the full URL of a tenant, e.g. http://acme.localhost:5173/login
export function buildTenantUrl(tenantName, path = "/") {
  const { protocol, port } = window.location;
  const portPart = port ? `:${port}` : "";
  return `${protocol}//${tenantName}.${BASE_DOMAIN}${portPart}${path}`;
}