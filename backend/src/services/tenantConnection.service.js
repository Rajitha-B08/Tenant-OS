import { getMasterConnection } from "../config/database.js";
import {
  DATABASE_NAME_PATTERN,
  TENANT_ID_PATTERN,
} from "../constants/tenant.constants.js";
import { RegistryError } from "./tenantRegistry.service.js";

const DEFAULT_MAX_CONNECTIONS = 50;
const DEFAULT_IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

// Map preserves insertion order, so the first key is always the least recently used (LRU).
// Each entry: { connection, databaseName, lastUsedAt, inUse }
const connectionCache = new Map();
const inFlight = new Map();

const metrics = {
  cacheHits: 0,
  cacheMisses: 0,
  connectionFailures: 0,
  evictions: 0,
};

let config = {
  maxConnections: DEFAULT_MAX_CONNECTIONS,
  idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
};

/**
 * Allows tests or startup config to override cache bounds safely.
 */
export const configureTenantConnectionManager = ({
  maxConnections,
  idleTimeoutMs,
} = {}) => {
  if (maxConnections !== undefined) {
    if (!Number.isInteger(maxConnections) || maxConnections < 1) {
      throw new Error("maxConnections must be a positive integer.");
    }
    config.maxConnections = maxConnections;
  }

  if (idleTimeoutMs !== undefined) {
    if (!Number.isFinite(idleTimeoutMs) || idleTimeoutMs < 0) {
      throw new Error("idleTimeoutMs must be a non-negative number.");
    }
    config.idleTimeoutMs = idleTimeoutMs;
  }
};

/**
 * Validates that the tenant object is safe to open a database connection for.
 * Never trusts raw client strings — checks canonical tenantId, server-generated
 * databaseName, and active status.
 */
const assertValidActiveTenant = (tenant) => {
  if (!tenant || typeof tenant !== "object") {
    throw new RegistryError(400, "INVALID_TENANT", "Tenant context is required.");
  }

  const { tenantId, databaseName, status } = tenant;

  if (typeof tenantId !== "string" || !TENANT_ID_PATTERN.test(tenantId)) {
    throw new RegistryError(400, "INVALID_TENANT", "Invalid tenant identifier.");
  }

  if (
    typeof databaseName !== "string" ||
    !DATABASE_NAME_PATTERN.test(databaseName)
  ) {
    throw new RegistryError(
      400,
      "INVALID_TENANT_DB",
      "Invalid tenant database name."
    );
  }

  if (status !== undefined && status !== "active") {
    if (status === "suspended") {
      throw new RegistryError(
        403,
        "TENANT_SUSPENDED",
        "This tenant account is suspended."
      );
    }
    if (status === "provisioning") {
      throw new RegistryError(
        503,
        "TENANT_NOT_READY",
        "This tenant is still being provisioned."
      );
    }
    throw new RegistryError(404, "TENANT_NOT_FOUND", "Tenant is not available.");
  }
};

/**
 * Moves an existing cache entry to the end (most recently used) and updates its timestamp.
 */
const touchEntry = (tenantId, entry) => {
  entry.lastUsedAt = Date.now();
  connectionCache.delete(tenantId);
  connectionCache.set(tenantId, entry);
};

/**
 * Evicts the oldest idle entry when the cache is at or above maxConnections.
 * Active connections (inUse > 0) are never evicted.
 */
const evictIfNeeded = () => {
  if (connectionCache.size < config.maxConnections) {
    return;
  }

  const now = Date.now();

  // First pass: prefer evicting any idle entry that exceeded idleTimeoutMs
  for (const [tenantId, entry] of connectionCache.entries()) {
    if (entry.inUse === 0 && now - entry.lastUsedAt >= config.idleTimeoutMs) {
      connectionCache.delete(tenantId);
      metrics.evictions += 1;
      return;
    }
  }

  // Second pass: evict the least-recently-used idle entry
  for (const [tenantId, entry] of connectionCache.entries()) {
    if (entry.inUse === 0) {
      connectionCache.delete(tenantId);
      metrics.evictions += 1;
      return;
    }
  }
};

/**
 * Evicts all idle connections that have exceeded idleTimeoutMs.
 */
export const evictIdleTenantConnections = () => {
  const now = Date.now();
  let removed = 0;

  for (const [tenantId, entry] of connectionCache.entries()) {
    if (entry.inUse === 0 && now - entry.lastUsedAt >= config.idleTimeoutMs) {
      connectionCache.delete(tenantId);
      metrics.evictions += 1;
      removed += 1;
    }
  }

  return removed;
};

/**
 * Returns a Mongoose Connection bound to the tenant's own database.
 * Uses masterConnection.useDb() so all tenant connections share the bounded
 * underlying MongoDB pool while remaining logically isolated per database.
 *
 * Concurrent first requests for the same tenant share a single in-flight promise.
 * Failed attempts are never cached.
 */
export const getTenantConnection = async (tenant, { connector } = {}) => {
  assertValidActiveTenant(tenant);

  const { tenantId, databaseName } = tenant;

  // 1. Cache hit
  const cached = connectionCache.get(tenantId);
  if (cached) {
    touchEntry(tenantId, cached);
    metrics.cacheHits += 1;
    return cached.connection;
  }

  // 2. Single-flight hit: another request is already opening this connection
  if (inFlight.has(tenantId)) {
    metrics.cacheHits += 1;
    return inFlight.get(tenantId);
  }

  // 3. Cache miss: create the connection inside a single-flight promise
  metrics.cacheMisses += 1;

  const createPromise = (async () => {
    try {
      const openConnection =
        connector ||
        ((dbName) => {
          const master = getMasterConnection();
          // useCache: false lets our bounded LRU Map own lifecycle and eviction
          return master.useDb(dbName, { useCache: false });
        });

      const connection = await openConnection(databaseName);

      if (!connection) {
        throw new Error("Failed to obtain tenant database connection.");
      }

      evictIfNeeded();

      connectionCache.set(tenantId, {
        connection,
        databaseName,
        lastUsedAt: Date.now(),
        inUse: 0,
      });

      return connection;
    } catch (error) {
      metrics.connectionFailures += 1;
      throw error;
    }
  })();

  inFlight.set(tenantId, createPromise);

  // Clean up AFTER the promise is stored. .finally() always runs later, even
  // when the promise has already failed, so a connector that throws at once
  // can no longer leave a failed promise behind in the map. The check makes
  // sure only this attempt's own entry is removed, and the final .catch stops
  // an unhandled rejection from the promise that .finally() creates.
  createPromise
    .finally(() => {
      if (inFlight.get(tenantId) === createPromise) {
        inFlight.delete(tenantId);
      }
    })
    .catch(() => {});

  return createPromise;
};

/**
 * Runs a callback with an acquired tenant connection, incrementing inUse so
 * the connection cannot be evicted while the operation is running.
 */
export const withTenantConnection = async (tenant, fn, options = {}) => {
  const connection = await getTenantConnection(tenant, options);
  const entry = connectionCache.get(tenant.tenantId);

  if (entry) {
    entry.inUse += 1;
  }

  try {
    return await fn(connection);
  } finally {
    if (entry && entry.inUse > 0) {
      entry.inUse -= 1;
      entry.lastUsedAt = Date.now();
    }
  }
};

/**
 * Removes a single tenant's connection from the cache (e.g., on tenant suspension).
 * Returns true if the tenant had a cached connection.
 */
export const closeTenantConnection = (tenantId) => {
  const entry = connectionCache.get(tenantId);
  if (!entry) {
    return false;
  }

  if (entry.inUse > 0) {
    throw new Error(
      `Cannot close connection for ${tenantId} while ${entry.inUse} request(s) are active.`
    );
  }

  connectionCache.delete(tenantId);
  return true;
};

/**
 * Clears all cached tenant connections during graceful shutdown.
 * Does not close the underlying master connection — database.js handles that.
 */
export const closeAllTenantConnections = () => {
  const count = connectionCache.size;
  connectionCache.clear();
  inFlight.clear();
  return count;
};

/**
 * Exposes safe operational metrics (no URIs, credentials, or tenant names).
 */
export const getTenantConnectionMetrics = () => ({
  activeConnections: connectionCache.size,
  inFlightConnections: inFlight.size,
  maxConnections: config.maxConnections,
  cacheHits: metrics.cacheHits,
  cacheMisses: metrics.cacheMisses,
  connectionFailures: metrics.connectionFailures,
  evictions: metrics.evictions,
});

/**
 * Resets metrics and config back to defaults (intended for tests).
 */
export const resetTenantConnectionManager = () => {
  connectionCache.clear();
  inFlight.clear();
  metrics.cacheHits = 0;
  metrics.cacheMisses = 0;
  metrics.connectionFailures = 0;
  metrics.evictions = 0;
  config = {
    maxConnections: DEFAULT_MAX_CONNECTIONS,
    idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  };
};
