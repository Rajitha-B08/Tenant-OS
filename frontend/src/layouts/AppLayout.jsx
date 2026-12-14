import { NavLink, Outlet } from "react-router-dom";
import styled from "styled-components";

const Shell = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  padding: 0 24px;
  background: #111827;
  color: #ffffff;
`;

const Brand = styled.span`
  font-size: 1.25rem;
  font-weight: 700;
`;

const Nav = styled.nav`
  display: flex;
  gap: 12px;
`;

const NavItem = styled(NavLink)`
  color: #d1d5db;
  text-decoration: none;
  padding: 6px 12px;
  border-radius: 6px;

  &:hover {
    background: #1f2937;
    color: #ffffff;
  }

  &.active {
    background: #2563eb;
    color: #ffffff;
  }
`;

const Main = styled.main`
  flex: 1;
  padding: 24px;
`;

const Footer = styled.footer`
  padding: 16px 24px;
  text-align: center;
  color: #6b7280;
  font-size: 0.875rem;
`;

function AppLayout() {
  return (
    <Shell>
      <Header>
        <Brand>TenantOS</Brand>
        <Nav>
          <NavItem to="/" end>
            Dashboard
          </NavItem>
          <NavItem to="/login">Login</NavItem>
        </Nav>
      </Header>

      <Main>
        <Outlet />
      </Main>

      <Footer>TenantOS &copy; {new Date().getFullYear()}</Footer>
    </Shell>
  );
}

export default AppLayout;