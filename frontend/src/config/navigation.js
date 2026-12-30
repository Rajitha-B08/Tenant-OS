// Navigation items and the permissions required to view each section.
export const navItems = [
  {
    label: "Dashboard",
    to: "/",
    end: true,
    permission: "dashboard:view",
  },
  {
    label: "Employees",
    to: "/employees",
    permission: "users:read",
  },
  {
    label: "Settings",
    to: "/settings",
    permission: "settings:read",
  },
];