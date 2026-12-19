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
