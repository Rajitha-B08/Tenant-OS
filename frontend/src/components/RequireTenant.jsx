import { Navigate, Outlet } from "react-router-dom";
import useTenant from "../hooks/useTenant.js";

function RequireTenant() {
  const { hasTenant } = useTenant();

  return hasTenant ? <Outlet /> : <Navigate to="/select-tenant" replace />;
}

export default RequireTenant;