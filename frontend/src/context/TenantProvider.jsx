import { useMemo } from "react";
import { TenantContext } from "./TenantContext.js";
import { getSubdomain } from "../utils/getSubdomain.js";

export function TenantProvider({ children }) {
  const value = useMemo(() => {
    const tenant = getSubdomain(window.location.hostname);

    return {
      tenant, // tenant name from the subdomain, or null on the root domain
      hasTenant: Boolean(tenant),
      // These are filled from the API in the next days (tenant details and branding)
      tenantInfo: null,
      loading: false,
      error: null,
    };
  }, []);

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}