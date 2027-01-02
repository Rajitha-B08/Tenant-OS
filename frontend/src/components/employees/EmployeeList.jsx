import { useMemo, useState } from "react";
import styled from "styled-components";
import Badge from "../ui/Badge.jsx";
import DataTable from "../ui/DataTable.jsx";
import StatusBadge from "./StatusBadge.jsx";
import { getEmployeeStatus } from "../../utils/employeeStatus.js";

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px;
  border-bottom: 1px solid #e5e7eb;
`;

const Controls = styled.div`
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 12px;
`;

const Search = styled.input`
  flex: 1;
  min-width: 200px;
  max-width: 320px;
  padding: 8px 12px;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font: inherit;
`;

const StatusFilter = styled.select`
  padding: 8px 12px;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  background: #ffffff;
  font: inherit;
`;

const Count = styled.span`
  color: #6b7280;
  font-size: 0.875rem;
`;

const columns = [
  { key: "name", header: "Name", render: (employee) => <strong>{employee.name}</strong> },
  { key: "email", header: "Email" },
  {
    key: "role",
    header: "Role",
    render: (employee) => (
      <Badge tone={employee.role === "Admin" ? "brand" : "neutral"}>{employee.role}</Badge>
    ),
  },
  {
    key: "employmentType",
    header: "Employment type",
    render: (employee) => employee.employmentType || "Not specified",
  },
  {
    key: "department",
    header: "Department",
    render: (employee) => employee.department || "Not assigned",
  },
  {
    key: "status",
    header: "Status",
    render: (employee) => <StatusBadge employee={employee} />,
  },
];

function matchesSearch(employee, text) {
  const query = text.trim().toLowerCase();
  if (!query) return true;

  return [employee.name, employee.email, employee.role, employee.department]
    .filter(Boolean)
    .some((value) => value.toLowerCase().includes(query));
}

// highlightEmail is optional: the row with this email is highlighted (for example a new invitation)
function EmployeeList({ employees, loading, emptyAction, highlightEmail }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");

  // The status filter only offers the statuses that exist in the list
  const statusOptions = useMemo(() => {
    const options = new Map();
    employees.forEach((employee) => {
      const { key, label } = getEmployeeStatus(employee);
      options.set(key, label);
    });
    return [...options.entries()];
  }, [employees]);

  const visibleEmployees = useMemo(
    () =>
      employees.filter((employee) => {
        const statusMatches = status === "all" || getEmployeeStatus(employee).key === status;
        return statusMatches && matchesSearch(employee, search);
      }),
    [employees, search, status]
  );

  const hasEmployees = employees.length > 0;

  return (
    <div>
      {!loading && hasEmployees && (
        <Toolbar>
          <Controls>
            <Search
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name, email, role or department"
              aria-label="Search employees"
            />
            <StatusFilter
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {statusOptions.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </StatusFilter>
          </Controls>
          <Count>
            Showing {visibleEmployees.length} of {employees.length}
          </Count>
        </Toolbar>
      )}

      <DataTable
        columns={columns}
        rows={visibleEmployees}
        loading={loading}
        loadingMessage="Loading employees..."
        emptyTitle={hasEmployees ? "No matching employees" : "No employees yet"}
        emptyDescription={
          hasEmployees ? "Try a different search or status filter." : "Add an employee to get started."
        }
        emptyAction={hasEmployees ? null : emptyAction}
        highlightRow={(employee) => Boolean(highlightEmail) && employee.email === highlightEmail}
      />
    </div>
  );
}

export default EmployeeList;