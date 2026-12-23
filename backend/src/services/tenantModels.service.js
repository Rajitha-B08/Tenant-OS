import {
  getTenantConnection,
  withTenantConnection,
} from "./tenantConnection.service.js";
import { getTenantModelsForConnection } from "../models/tenant/index.js";

const initializedConnections = new WeakSet();

/**
 * Returns connection-bound models for a validated tenant object.
 */
export const getTenantModels = async (tenant, options = {}) => {
  const connection = await getTenantConnection(tenant, options);
  return getTenantModelsForConnection(connection);
};

/**
 * Runs a callback with tenant-scoped models while holding the connection's
 * inUse guard so LRU eviction cannot close it mid-request.
 */
export const withTenantModels = async (tenant, fn, options = {}) =>
  withTenantConnection(
    tenant,
    async (connection) => {
      const models = getTenantModelsForConnection(connection);
      return fn(models, connection);
    },
    options
  );

/**
 * Deterministically creates indexes for all tenant-scoped models on a tenant DB.
 * Memoized per connection instance so repeated requests do not re-sync indexes.
 */
export const ensureTenantIndexes = async (tenant, options = {}) =>
  withTenantConnection(
    tenant,
    async (connection) => {
      if (initializedConnections.has(connection)) {
        return { initialized: false, alreadyInitialized: true };
      }

      const models = getTenantModelsForConnection(connection);
      await Promise.all(
        Object.values(models).map((model) => model.createIndexes())
      );

      initializedConnections.add(connection);
      return { initialized: true, alreadyInitialized: false };
    },
    options
  );
