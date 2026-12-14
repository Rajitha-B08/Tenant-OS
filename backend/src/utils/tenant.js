function getTenantId(req) {
  if (req.tenant) return req.tenant._id || req.tenant.id;
  return req.tenantId;
}

module.exports = { getTenantId };