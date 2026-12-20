const User = require('../models/User');
const Role = require('../models/Role');
const { getTenantConnection, getTenantDbMode } = require('./tenant');

/** Compile (once) and return the auth models on a specific connection. */
function modelsForConnection(connection) {
  return {
    User: connection.models.User || connection.model('User', User.schema),
    Role: connection.models.Role || connection.model('Role', Role.schema),
  };
}

function getModels(req) {
  if (getTenantDbMode() === 'shared') return { User, Role };

  const connection = getTenantConnection(req);
  if (!connection) {
    throw new Error('Tenant database connection missing: the tenant middleware must run before auth routes');
  }
  return modelsForConnection(connection);
}

const getUserModel = (req) => getModels(req).User;
const getRoleModel = (req) => getModels(req).Role;

module.exports = { getModels, getUserModel, getRoleModel, modelsForConnection };