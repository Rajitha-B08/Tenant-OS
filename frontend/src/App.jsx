import { Route, Routes } from "react-router-dom";
import BrandingApplier from "./components/BrandingApplier.jsx";
import RequireTenant from "./components/RequireTenant.jsx";
import AuthLayout from "./layouts/AuthLayout.jsx";
import DashboardLayout from "./layouts/DashboardLayout.jsx";
import Employees from "./pages/Employees.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import NotFound from "./pages/NotFound.jsx";
import SelectTenant from "./pages/SelectTenant.jsx";
import Settings from "./pages/Settings.jsx";

function App() {
  return (
    <>
      <BrandingApplier />
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="/select-tenant" element={<SelectTenant />} />
        </Route>

        <Route element={<RequireTenant />}>
          <Route element={<DashboardLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/employees" element={<Employees />} />
            <Route path="/settings" element={<Settings />} />
          </Route>

          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

export default App;