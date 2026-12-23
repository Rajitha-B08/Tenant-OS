import PageHeader from "../components/ui/PageHeader.jsx";
import StatCard from "../components/ui/StatCard.jsx";
import StatGrid from "../components/ui/StatGrid.jsx";
import useTenant from "../hooks/useTenant.js";

function Home() {
  const { tenant, tenantInfo } = useTenant();
  const tenantName = tenantInfo?.name ?? tenant;

  return (
    <div>
      <PageHeader title="Dashboard" description={`Overview for ${tenantName}`} />

      <StatGrid>
        <StatCard label="Employees" value="—" hint="Will be loaded from the API" />
        <StatCard label="Pending invitations" value="—" hint="Will be loaded from the API" />
        <StatCard label="Roles" value="—" hint="Will be loaded from the API" />
        <StatCard label="API usage" value="—" hint="Will be loaded from the API" />
      </StatGrid>
    </div>
  );
}

export default Home;