// GET /tenants/current -> { slug, name, status, branding?: { primaryColor, logoUrl } }
export function toSettings(data) {
  const branding = data?.branding;
  return {
    name: data?.name ?? '',
    logoUrl: branding?.logoUrl ?? '',
    primaryColor: branding?.primaryColor ?? '',
  };
}

// The branding the server accepts: only these two fields; an empty logo means "no logo".
export function toBrandingPayload({ logoUrl = '', primaryColor = '' }) {
  const logo = logoUrl.trim();
  return {
    primaryColor: primaryColor.trim().toLowerCase(),
    logoUrl: logo === '' ? null : logo,
  };
}