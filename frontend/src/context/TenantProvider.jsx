import { useCallback, useEffect, useMemo, useState } from "react";
import { TenantContext } from "./TenantContext.js";
import { fetchCurrentTenant } from "../api/tenantApi.js";
import { getSubdomain } from "../utils/getSubdomain.js";
import { getApiError } from "../utils/apiError.js";

export function TenantProvider({ children }) {
  // The tenant name comes from the subdomain and never changes without a page load
  const tenant = useMemo(() => getSubdomain(window.location.hostname), []);

  const [tenantInfo, setTenantInfo] = useState(null);
  const [loading, setLoading] = useState(Boolean(tenant));
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!tenant) return undefined;

    let cancelled = false;

    fetchCurrentTenant()
      .then((info) => {
        if (cancelled) return;
        setTenantInfo(info);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setTenantInfo(null);
        setError(getApiError(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tenant, attempt]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setAttempt((count) => count + 1);
  }, []);

  // Reload tenant metadata after an administrator saves branding settings.
  const refresh = retry;

  const value = useMemo(
    () => ({
      tenant, // tenant name from the subdomain, or null on the root domain
      hasTenant: Boolean(tenant),
      tenantInfo, // { slug, name, status } from the API, or null
      loading,
      error,
      retry,
      refresh,
    }),
    [tenant, tenantInfo, loading, error, retry, refresh]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}