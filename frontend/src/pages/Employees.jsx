import Button from "../components/ui/Button.jsx";
import Card from "../components/ui/Card.jsx";
import PageHeader from "../components/ui/PageHeader.jsx";

function Employees() {
  return (
    <div>
      <PageHeader
        title="Employees"
        description="Manage the people in your workspace."
        action={<Button disabled>Invite employee</Button>}
      />
      <Card>The employee list will be built here.</Card>
    </div>
  );
}

export default Employees;