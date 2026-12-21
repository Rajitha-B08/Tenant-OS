const toArray = (value) => (Array.isArray(value) ? value : []);

function hasPermission(userPermissions, key) {
  return toArray(userPermissions).includes(key);
}

function hasAllPermissions(userPermissions, keys) {
  return toArray(keys).every((key) => hasPermission(userPermissions, key));
}

function hasAnyPermission(userPermissions, keys) {
  return toArray(keys).some((key) => hasPermission(userPermissions, key));
}

/** True when every permission in `subset` is also in `superset`. */
function isSubset(subset, superset) {
  return toArray(subset).every((key) => toArray(superset).includes(key));
}

module.exports = { hasPermission, hasAllPermissions, hasAnyPermission, isSubset };