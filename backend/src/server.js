import { config } from "./config/env.js";
import app from "./app.js";
import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  pingMasterDatabase,
} from "./config/database.js";
import { registerReadinessCheck } from "./services/health.service.js";

let server;
let isShuttingDown = false;

async function start() {
  try {
    await connectMasterDatabase();
  } catch (error) {
    console.error(error.message);
    console.error("Is MongoDB running? Start it with: docker compose up -d");
    process.exitCode = 1;
    return;
  }

  // /ready now reports the master database status
  registerReadinessCheck("master-db", pingMasterDatabase);

  server = app.listen(config.port, () => {
    console.log("\n=================================");
    console.log("       TenantOS Backend");
    console.log("=================================");
    console.log(`Environment: ${config.nodeEnv}`);
    console.log(`Server: http://localhost:${config.port}`);
    console.log(
      `Health: http://localhost:${config.port}/api/v1/health`
    );
    console.log(`Ready: http://localhost:${config.port}/ready`);
    console.log("=================================\n");
  });

  server.on("error", async (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${config.port} is already in use.`);
    } else {
      console.error("Server startup error:", error);
    }

    process.exitCode = 1;
    await disconnectMasterDatabase();
  });
}

async function shutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;
  console.log(`${signal} received. Shutting down...`);

  // Safety net: force exit if shutdown hangs
  const forceTimer = setTimeout(() => {
    console.error("Shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
      });
      console.log("TenantOS server stopped safely.");
    }
  } catch (error) {
    console.error("Server shutdown failed:", error);
    process.exitCode = 1;
  }

  try {
    await disconnectMasterDatabase();
  } catch (error) {
    console.error("Database shutdown failed:", error);
    process.exitCode = 1;
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

start();
