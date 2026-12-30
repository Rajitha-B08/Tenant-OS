import Badge from "../ui/Badge.jsx";
import { getEmployeeStatus } from "../../utils/employeeStatus.js";

function StatusBadge({ employee }) {
  const { label, tone } = getEmployeeStatus(employee);

  return <Badge tone={tone}>{label}</Badge>;
}

export default StatusBadge;