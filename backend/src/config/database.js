import mongoose from "mongoose";
import { config } from "./env.js";

const DEFAULT_OPTIONS = {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 45000,
};

let masterConnection = null;
let connectPromise = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Logs never include the connection string because it can hold a password
const attachListeners = (connection) => {
  connection.on("disconnected", () =>
    console.warn("[master-db] disconnected")
  );
  connection.on("reconnected", () =>
    console.log("[master-db] reconnected")
  );
  connection.on("error", (error) =>
    console.error("[master-db] error:", error.message)
  );
};

export const isMasterConnected = () =>
  masterConnection !== null && masterConnection.readyState === 1;

export const getMasterConnection = () => {
  if (!masterConnection) {
    throw new Error("The master database connection has not been initialised.");
  }
  return masterConnection;
};

// Opens one dedicated connection for the master registry.
// Safe to call many times: concurrent calls share a single attempt.
export const connectMasterDatabase = async ({
  uri = config.masterMongoUri,
  retries = 3,
  retryDelayMs = 1000,
  ...overrides
} = {}) => {
  if (masterConnection) return masterConnection;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    let lastError;

    for (let attempt = 1; attempt <= retries; attempt++) {
      const connection = mongoose.createConnection(uri, {
        ...DEFAULT_OPTIONS,
        ...overrides,
      });

      try {
        await connection.asPromise();
        attachListeners(connection);
        masterConnection = connection;
        console.log("[master-db] connected");
        return connection;
      } catch (error) {
        lastError = error;
        await connection.close().catch(() => {});
        console.warn(
          `[master-db] attempt ${attempt}/${retries} failed: ${error.message}`
        );

        if (attempt < retries) {
          await sleep(retryDelayMs * attempt);
        }
      }
    }

    throw new Error("Could not connect to the master database.", {
      cause: lastError,
    });
  })();

  try {
    return await connectPromise;
  } finally {
    connectPromise = null;
  }
};

// Used by the /ready route
export const pingMasterDatabase = async () => {
  if (!isMasterConnected()) {
    throw new Error("Master database is not connected");
  }
  await masterConnection.db.command({ ping: 1 });
  return true;
};

export const disconnectMasterDatabase = async () => {
  if (!masterConnection) return;

  const connection = masterConnection;
  masterConnection = null;

  await connection.close();
  console.log("[master-db] connection closed");
};
