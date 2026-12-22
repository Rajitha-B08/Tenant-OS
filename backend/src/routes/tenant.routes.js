import { Router } from "express";
import { requirePlatformKey } from "../middleware/platformAuth.middleware.js";
import { resolveTenant } from "../middleware/tenantResolver.js";
import {
  createTenantHandler,
  getCurrentTenantHandler,
} from "../controllers/tenant.controller.js";

const router = Router();

// Platform-level: creates a tenant, so no tenant exists yet. Uses the platform key.
router.post("/", requirePlatformKey, createTenantHandler);

// Tenant-level: needs the X-Tenant header
router.get("/current", resolveTenant, getCurrentTenantHandler);

export default router;
