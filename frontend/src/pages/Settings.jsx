import Alert from "../components/ui/Alert.jsx";
import Card from "../components/ui/Card.jsx";
import PageHeader from "../components/ui/PageHeader.jsx";

function Settings() {
  return (
    <div>
      <PageHeader
        title="Settings"
        description="Tenant profile and branding."
      />
      <Alert tone="info">
        Tenant profile editing will be available once the tenant settings APIs are ready.
      </Alert>
      <Card style={{ marginTop: 16 }}>
        Tenant profile and settings will be built here.
      </Card>
    </div>
  );
}

export default Settings;