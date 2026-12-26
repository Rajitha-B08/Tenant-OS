const toArray = (value) => (Array.isArray(value) ? value : []);

export function hasPermission(userPermissions, key) {
  return toArray(userPermissions).includes(key);
}

export function hasAllPermissions(userPermissions, keys) {
  return toArray(keys).every((key) => hasPermission(userPermissions, key));
}

export function hasAnyPermission(userPermissions, keys) {
  return toArray(keys).some((key) => hasPermission(userPermissions, key));
}

/** True when every permission in `subset` is also in `superset`. */
export function isSubset(subset, superset) {
  return toArray(subset).every((key) => toArray(superset).includes(key));
}