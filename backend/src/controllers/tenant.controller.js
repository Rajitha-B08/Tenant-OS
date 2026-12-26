import { provisionTenant } from "../services/tenantProvisioning.service.js";

// POST /api/v1/tenants
// 201: a new tenant was created. 200: the same request was repeated.
export const createTenantHandler = async (req, res, next) => {
  try {
    const { tenant, created } = await provisionTenant(req.body, {
      requestId: req.id,
    });

    res.status(created ? 201 : 200).json({
      success: true,
      data: tenant.toJSON(),
      requestId: req.id || null,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/v1/tenants/current
// Tells the frontend which tenant the X-Tenant header resolved to.
// Only fields that are safe to show on a login page are returned.
// "branding" is left out when the tenant has none, and the frontend then
// uses its default theme.
export const getCurrentTenantHandler = (req, res) => {
  const { slug, name, status, branding } = req.tenant;

  res.status(200).json({
    success: true,
    data: { slug, name, status, ...(branding && { branding }) },
    requestId: req.id || null,
  });
};
