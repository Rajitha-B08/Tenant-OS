import { useEffect } from "react";
import useBranding from "../hooks/useBranding.js";

// Writes the tenant's brand colours into CSS variables and sets the page title
function BrandingApplier() {
  const { companyName, primaryColor, primaryHover, primaryDark, primarySoft, primarySurface, onPrimary } = useBranding();

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--color-primary", primaryColor);
    root.style.setProperty("--color-primary-hover", primaryHover);
    root.style.setProperty("--color-on-primary", onPrimary);
    root.style.setProperty("--color-primary-dark", primaryDark);
    root.style.setProperty("--color-primary-soft", primarySoft);
    root.style.setProperty("--color-primary-surface", primarySurface);
    root.style.setProperty("--color-page-bg", primarySurface);
  }, [primaryColor, primaryHover, primaryDark, primarySoft, primarySurface, onPrimary]);

  useEffect(() => {
    document.title = companyName ? `${companyName} | TenantOS` : "TenantOS";
  }, [companyName]);

  return null;
}

export default BrandingApplier;