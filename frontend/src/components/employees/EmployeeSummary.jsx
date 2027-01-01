import StatCard from "../ui/StatCard.jsx";
import StatGrid from "../ui/StatGrid.jsx";
import { getEmployeeStatus } from "../../utils/employeeStatus.js";

// Counts people by status, for the employees loaded on the page
function EmployeeSummary({ employees, loading }) {
  const count = (...keys) =>
    employees.filter((employee) => keys.includes(getEmployeeStatus(employee).key)).length;
  const show = (number) => (loading ? "—" : number);

  return (
    <div style={{ marginBottom: 20 }}>
      <StatGrid>
        <StatCard label="Total people" value={show(employees.length)} />
        <StatCard label="Active" value={show(count("active"))} />
        <StatCard label="Invited" value={show(count("invited", "pending"))} hint="Waiting to accept" />
        <StatCard label="Suspended" value={show(count("suspended"))} />
      </StatGrid>
    </div>
  );
}

export default EmployeeSummary;