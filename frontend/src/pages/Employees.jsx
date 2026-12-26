import { useState } from "react";
import Badge from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import Card from "../components/ui/Card.jsx";
import DataTable from "../components/ui/DataTable.jsx";
import Modal from "../components/ui/Modal.jsx";
import PageHeader from "../components/ui/PageHeader.jsx";

const columns = [
  { key: "name", header: "Name" },
  { key: "email", header: "Email" },
  {
    key: "role",
    header: "Role",
    render: (row) => <Badge tone="brand">{row.role}</Badge>,
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <Badge tone={row.status === "active" ? "success" : "warning"}>{row.status}</Badge>
    ),
  },
];

// The employee list will come from the API later, so the table is empty for now
const employees = [];

function Employees() {
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Employees"
        description="Manage the people in your workspace."
        action={<Button onClick={() => setInviteOpen(true)}>Invite employee</Button>}
      />

      <Card style={{ padding: 0 }}>
        <DataTable
          columns={columns}
          rows={employees}
          emptyTitle="No employees yet"
          emptyDescription="The employee list will appear here once it is connected to the API."
        />
      </Card>

      <Modal open={inviteOpen} title="Invite employee" onClose={() => setInviteOpen(false)}>
        <p>The invitation form will be built here.</p>
        <Button variant="secondary" onClick={() => setInviteOpen(false)}>
          Close
        </Button>
      </Modal>
    </div>
  );
}

export default Employees;