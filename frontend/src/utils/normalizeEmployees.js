const NO_NAME = "Not set yet";

// Makes both list shapes look the same for the UI:
// - { name, role, isActive } from the employee API
// - { email, roleIds, status } from the users API (invited people have no name yet)
export function normalizeEmployees(items, roles = []) {
  const roleNames = new Map(roles.map((role) => [String(role.id), role.name]));

  return items.map((item) => {
    const roleIds = item.roleIds ?? (item.roleId ? [item.roleId] : []);
    const namesFromIds = roleIds
      .map((id) => roleNames.get(String(id)))
      .filter(Boolean)
      .join(", ");
    const roleName = typeof item.role === "string" ? item.role : item.role?.name;

    return {
      ...item,
      name: item.name || NO_NAME,
      role: roleName || namesFromIds || "No role",
      isActive: item.isActive ?? item.status === "active",
    };
  });
}