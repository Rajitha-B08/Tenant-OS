const User = require('../models/User');
const { getTenantConnection, getTenantDbMode } = require('./tenant');

function getUserModel(req) {
  if (getTenantDbMode() === 'shared') return User;

  const connection = getTenantConnection(req);
  if (!connection) {
    throw new Error('Tenant database connection missing: the tenant middleware must run before auth routes');
  }
  return connection.models.User || connection.model('User', User.schema);
}

module.exports = { getUserModel };