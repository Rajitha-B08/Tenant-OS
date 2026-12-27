import {
  registerTenantUser,
  authenticateTenantUser,
} from "../services/auth.service.js";
import { RegistryError } from "../services/tenantRegistry.service.js";

const requireTenantContext = (req) => {
  if (!req.tenant || !req.tenant.tenantId || !req.tenant.databaseName) {
    throw new RegistryError(
      400,
      "TENANT_CONTEXT_REQUIRED",
      "Tenant context must be resolved before authentication."
    );
  }
  return req.tenant;
};

export const registerHandler = async (req, res, next) => {
  try {
    const tenant = requireTenantContext(req);
    const { email, password } = req.body ?? {};

    const user = await registerTenantUser(
      tenant,
      { email, password },
      { requestId: req.id || null }
    );

    res.status(201).json({
      success: true,
      data: user,
      requestId: req.id || null,
    });
  } catch (error) {
    next(error);
  }
};

export const loginHandler = async (req, res, next) => {
  try {
    const tenant = requireTenantContext(req);
    const { email, password } = req.body ?? {};

    const session = await authenticateTenantUser(
      tenant,
      { email, password },
      { requestId: req.id || null }
    );

    res.status(200).json({
      success: true,
      data: session,
      requestId: req.id || null,
    });
  } catch (error) {
    next(error);
  }
};
