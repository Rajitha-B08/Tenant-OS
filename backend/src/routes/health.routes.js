import { Router } from "express";
import { runReadinessChecks } from "../services/health.service.js";

const router = Router();

// Liveness: the process is running. It does not check the database.
router.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "TenantOS backend is running successfully",
    data: {
      service: "tenantos-backend",
      environment: process.env.NODE_ENV || "development",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    requestId: req.id || null,
  });
});

// Readiness: required dependencies are reachable
router.get("/ready", async (req, res, next) => {
  try {
    const { ready, checks } = await runReadinessChecks();

    res.status(ready ? 200 : 503).json({
      success: ready,
      data: { status: ready ? "ready" : "not_ready", checks },
      requestId: req.id || null,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
