import { Route, Routes } from "react-router-dom";
import BrandingApplier from "./components/BrandingApplier.jsx";
import RequireTenant from "./components/RequireTenant.jsx";
import ProtectedRoute from "./components/auth/ProtectedRoute.jsx";
import RequirePermission from "./components/auth/RequirePermission.jsx";
import AuthLayout from "./layouts/AuthLayout.jsx";
import DashboardLayout from "./layouts/DashboardLayout.jsx";
import Employees from "./pages/Employees.jsx";
import Attendance from "./pages/Attendance.jsx";
import MyJourney from "./pages/MyJourney.jsx";
import Progress from "./pages/Progress.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import NotFound from "./pages/NotFound.jsx";
import SelectTenant from "./pages/SelectTenant.jsx";
import TenantSettings from "./pages/TenantSettings.jsx";
import useTenant from "./hooks/useTenant.js";

function SettingsRoute() {
  const { refresh } = useTenant();
  return <TenantSettings onSaved={refresh} />;
}

function App() {
  return (
    <>
      <BrandingApplier />
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="/select-tenant" element={<SelectTenant />} />
        </Route>

        <Route element={<RequireTenant />}>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>

          <Route element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
            <Route
              path="/"
              element={<RequirePermission permission="dashboard:view"><Home /></RequirePermission>}
            />
            <Route
              path="/employees"
              element={<RequirePermission permission="users:read"><Employees /></RequirePermission>}
            />
            <Route path="/attendance" element={<RequirePermission permission="attendance:checkin"><Attendance /></RequirePermission>} />
            <Route path="/journey" element={<RequirePermission permission="journey:read"><MyJourney /></RequirePermission>} />
            <Route path="/progress" element={<RequirePermission permission="progress:read"><Progress /></RequirePermission>} />
            <Route
              path="/settings"
              element={<RequirePermission permission="settings:read"><SettingsRoute /></RequirePermission>}
            />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

export default App;