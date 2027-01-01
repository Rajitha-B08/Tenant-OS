import { getTenantConnection } from '../services/tenantConnection.service.js';
import { userSchema } from '../models/User.js';
import { roleSchema } from '../models/Role.js';
import { attendanceSchema } from '../models/Attendance.js';
import { progressItemSchema } from '../models/ProgressItem.js';
import { invitationSchema } from '../models/Invitation.js';

// connection -> Promise<{ User, Role }>. A WeakMap lets a connection that has been
// dropped from the connection cache be garbage collected together with its models.
const readyModels = new WeakMap();

/** Create (once per connection) and return the auth models on a connection. */
export function modelsForConnection(connection) {
  return {
    User: connection.models.User ||
      connection.model('User', userSchema),

    Role: connection.models.Role ||
      connection.model('Role', roleSchema),

    Attendance: connection.models.Attendance ||
      connection.model('Attendance', attendanceSchema),

    ProgressItem: connection.models.ProgressItem ||
      connection.model('ProgressItem', progressItemSchema),

    Invitation: connection.models.Invitation ||
      connection.model('Invitation', invitationSchema),
  };
}

/**
 * Same models, but only resolves after their indexes exist. Concurrent first
 * requests share one attempt, and a failed attempt is not remembered, so the
 * next request tries again.
 */
export function getReadyModels(connection) {
  let pending = readyModels.get(connection);
  if (!pending) {
    const models = modelsForConnection(connection);
    pending = Promise.all([
      models.User.init(),
      models.Role.init(),
      models.Attendance.init(),
      models.ProgressItem.init(),
      models.Invitation.init(),
    ]).then(() => models);
    readyModels.set(connection, pending);
    pending.catch(() => {
      if (readyModels.get(connection) === pending) readyModels.delete(connection);
    });
  }
  return pending;
}

/**
 * The models for a resolved tenant (req.tenant).
 *
 *   const { User, Role } = await getTenantModels(req.tenant);
 *
 * Errors from the connection service (suspended or unknown tenant, and so on) are
 * passed through unchanged so the platform error handler can answer them.
 *
 * @param {object} tenant   req.tenant from the tenant resolver
 * @param {object} [options] passed to getTenantConnection (tests inject a `connector`)
 */
export async function getTenantModels(tenant, options) {
  const connection = await getTenantConnection(tenant, options);
  return getReadyModels(connection);
}