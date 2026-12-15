import useSubdomain from "../hooks/useSubdomain.js";

function Home() {
  const tenant = useSubdomain();

  return (
    <div>
      <h1>Dashboard</h1>
      {tenant ? (
        <p>
          Current tenant: <strong>{tenant}</strong>
        </p>
      ) : (
        <p>
          No tenant detected. Open the app from a tenant subdomain, for example
          http://acme.localhost:5173
        </p>
      )}
    </div>
  );
}

export default Home;