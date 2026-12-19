import { Router } from "express";
import { requirePlatformKey } from "../middleware/platformAuth.middleware.js";
import { createTenantHandler } from "../controllers/tenant.controller.js";

const router = Router();

router.post("/", requirePlatformKey, createTenantHandler);

export default router;
