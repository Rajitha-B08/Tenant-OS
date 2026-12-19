import Button from "../components/ui/Button.jsx";
import Card from "../components/ui/Card.jsx";
import EmptyState from "../components/ui/EmptyState.jsx";
import PageHeader from "../components/ui/PageHeader.jsx";

function Employees() {
  return (
    <div>
      <PageHeader
        title="Employees"
        description="Manage the people in your workspace."
        action={<Button disabled>Invite employee</Button>}
      />
      <Card>
        <EmptyState
          title="No employees yet"
          description="The employee list will appear here once it is connected to the API."
        />
      </Card>
    </div>
  );
}

export default Employees;