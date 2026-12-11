import "dotenv/config";
import app from "./app.js";

const PORT = Number(process.env.PORT) || 5000;

const server = app.listen(PORT, () => {
  console.log("-------------------------------------");
  console.log("       TenantOS Backend Server       ");
  console.log("-------------------------------------");
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
  console.log(`Server: http://localhost:${PORT}`);
  console.log(`Health: http://localhost:${PORT}/api/v1/health`);
  console.log("-------------------------------------");
});

function shutdown(signal) {
  console.log(`${signal} received. Shutting down server...`);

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
