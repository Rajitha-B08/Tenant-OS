function getTenantId(req) {
  if (req.tenant) return req.tenant._id || req.tenant.id;
  return req.tenantId;
}

function getTenantConnection(req) {
  return req.tenantConnection || req.tenantDb || (req.tenant && req.tenant.connection) || null;
}

function getTenantDbMode() {
  const mode = process.env.TENANT_DB_MODE || 'shared';
  if (mode !== 'shared' && mode !== 'per-tenant') {
    throw new Error(`Invalid TENANT_DB_MODE "${mode}". Use "shared" or "per-tenant".`);
  }
  return mode;
}

module.exports = { getTenantId, getTenantConnection, getTenantDbMode };