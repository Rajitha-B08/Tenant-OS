import { NavLink } from "react-router-dom";
import styled from "styled-components";
import TenantLogo from "./TenantLogo.jsx";
import useBranding from "../hooks/useBranding.js";

const navItems = [
  { label: "Dashboard", to: "/", end: true },
  { label: "Employees", to: "/employees" },
  { label: "Settings", to: "/settings" },
];

const Aside = styled.aside`
  width: 240px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: #111827;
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
  border-bottom: 1px solid #1f2937;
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
    background: #1f2937;
    color: #ffffff;
  }

  &.active {
    background: var(--color-primary);
    color: var(--color-on-primary);
  }
`;

function Sidebar() {
  const { companyName, logoUrl } = useBranding();
  const displayName = companyName ?? "TenantOS";

  return (
    <Aside>
      <Brand>
        <TenantLogo name={displayName} logoUrl={logoUrl} />
        <BrandName>{displayName}</BrandName>
      </Brand>
      <Nav>
        {navItems.map((item) => (
          <NavItem key={item.to} to={item.to} end={item.end}>
            {item.label}
          </NavItem>
        ))}
      </Nav>
    </Aside>
  );
}

export default Sidebar;