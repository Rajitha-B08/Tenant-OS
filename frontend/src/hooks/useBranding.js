import { useMemo } from "react";
import useTenant from "./useTenant.js";
import { normalizeBranding } from "../utils/branding.js";

function useBranding() {
  const { tenantInfo } = useTenant();

  return useMemo(
    () => ({
      companyName: tenantInfo?.name ?? null,
      ...normalizeBranding(tenantInfo?.branding),
    }),
    [tenantInfo]
  );
}

export default useBranding;