export const EMPLOYEE_STATUSES = {
  active: { label: "Active", tone: "success" },
  invited: { label: "Invited", tone: "warning" },
  pending: { label: "Pending", tone: "warning" },
  suspended: { label: "Suspended", tone: "danger" },
  inactive: { label: "Inactive", tone: "neutral" },
  disabled: { label: "Disabled", tone: "neutral" },
  revoked: { label: "Revoked", tone: "neutral" },
};

// Uses the status sent by the API, or falls back to isActive when only that is sent
export function getEmployeeStatus(employee) {
  const key = employee.status ?? (employee.isActive ? "active" : "inactive");
  const info = EMPLOYEE_STATUSES[key] ?? { label: key, tone: "neutral" };

  return { key, ...info };
}