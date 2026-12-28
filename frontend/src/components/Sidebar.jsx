import { NavLink } from "react-router-dom";
import styled from "styled-components";
import TenantLogo from "./TenantLogo.jsx";
import useBranding from "../hooks/useBranding.js";
import useAuth from "../hooks/useAuth.js";

const navItems = [
  { label: "Dashboard", to: "/", end: true, permission: "dashboard:view" },
  { label: "Employees", to: "/employees", permission: "users:read" },
  { label: "My Journey", to: "/journey", permission: "journey:read" },
  { label: "Attendance", to: "/attendance", permission: "attendance:checkin" },
  { label: "Progress", to: "/progress", permission: "progress:read" },
  { label: "Settings", to: "/settings", permission: "settings:read" },
];

const Aside = styled.aside`
  width: 240px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-primary-dark, #111827);
  color: #ffffff;
`;

const Brand = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  height: 64px;
  padding: 0 20px;
  font-size: 1.1rem;
  font-weight: 700;
  border-bottom: 1px solid var(--color-primary, #1f2937);
`;

const BrandName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Nav = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 12px;
`;

const NavItem = styled(NavLink)`
  color: #d1d5db;
  text-decoration: none;
  padding: 10px 12px;
  border-radius: 6px;

  &:hover {
    background: var(--color-primary-hover, #1f2937);
    color: #ffffff;
  }

  &.active {
    background: var(--color-primary);
    color: var(--color-on-primary);
  }
`;

function Sidebar() {
  const { companyName, logoUrl } = useBranding();
  const { user } = useAuth();
  const displayName = companyName ?? "TenantOS";
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const visibleItems = navItems.filter((item) => permissions.includes(item.permission));

  return (
    <Aside>
      <Brand>
        <TenantLogo name={displayName} logoUrl={logoUrl} />
        <BrandName>{displayName}</BrandName>
      </Brand>
      <Nav aria-label="Main navigation">
        {visibleItems.map((item) => (
          <NavItem key={item.to} to={item.to} end={item.end}>
            {item.label}
          </NavItem>
        ))}
      </Nav>
    </Aside>
  );
}

export default Sidebar;