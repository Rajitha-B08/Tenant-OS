import PageHeader from "../components/ui/PageHeader.jsx";
import StatCard from "../components/ui/StatCard.jsx";
import StatGrid from "../components/ui/StatGrid.jsx";
import useSubdomain from "../hooks/useSubdomain.js";

function Home() {
  const tenant = useSubdomain();

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={
          tenant
            ? `Overview for ${tenant}`
            : "No tenant detected. Open the app from a tenant subdomain, for example http://acme.localhost:5173"
        }
      />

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