import { config } from "./config/env.js";
import app from "./app.js";

const server = app.listen(config.port, () => {
  console.log("\n=================================");
  console.log("       TenantOS Backend");
  console.log("=================================");
  console.log(`Environment: ${config.nodeEnv}`);
  console.log(`Server: http://localhost:${config.port}`);
  console.log(
    `Health: http://localhost:${config.port}/api/v1/health`
  );
  console.log("=================================\n");
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${config.port} is already in use.`);
  } else {
    console.error("Server startup error:", error);
  }

  process.exitCode = 1;
});

let isShuttingDown = false;

function shutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;
  console.log(`${signal} received. Shutting down...`);

  server.close((error) => {
    if (error) {
      console.error("Server shutdown failed:", error);
      process.exitCode = 1;
    } else {
      console.log("TenantOS server stopped safely.");
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
