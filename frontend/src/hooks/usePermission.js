import useAuth from './useAuth';

export function useHasPermission(permission) {
  const { user } = useAuth();
  return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(permission));
}

export function useHasAnyPermission(permissions) {
  const { user } = useAuth();
  const granted = user && Array.isArray(user.permissions) ? user.permissions : [];
  return permissions.some((permission) => granted.includes(permission));
}