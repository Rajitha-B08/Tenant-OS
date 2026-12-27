import { provisionTenant } from "../services/tenantProvisioning.service.js";
import { setTenantBranding } from "../services/tenantBranding.service.js";
import { getTenantEventModel } from "../models/master/index.js";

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

// PUT /api/v1/tenants/current/branding
// Only the resolved tenant's branding can be changed; the route requires an
// authenticated user with settings:update permission.
export const updateCurrentTenantBrandingHandler = async (req, res, next) => {
  try {
    const tenant = req.tenant;
    const updatedTenant = await setTenantBranding(tenant.tenantId, req.body);

    await getTenantEventModel().create({
      tenantId: tenant.tenantId,
      action: "tenant.branding.updated",
      outcome: "success",
      requestId: req.id || undefined,
      actorId: req.user?.id ? String(req.user.id) : undefined,
    });

    res.status(200).json({
      success: true,
      data: { branding: updatedTenant.branding ?? null },
      requestId: req.id || null,
    });
  } catch (error) {
    next(error);
  }
};
