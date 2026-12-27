import styled from "styled-components";
import TenantSwitcher from "./TenantSwitcher.jsx";
import Button from "./ui/Button.jsx";
import useAuth from "../hooks/useAuth.js";

const Bar = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  padding: 0 24px;
  background: #ffffff;
  border-bottom: 1px solid #e5e7eb;
`;

const Title = styled.span`
  font-weight: 600;
  color: #111827;
`;

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
`;

const UserName = styled.span`
  color: #374151;
  font-size: 0.9rem;
`;

function Topbar() {
  const { user, logout } = useAuth();

  return (
    <Bar>
      <Title>Workspace</Title>
      <Right>
        <TenantSwitcher />
        {user && <UserName>{user.name}</UserName>}
        <Button variant="secondary" onClick={logout}>
          Log out
        </Button>
      </Right>
    </Bar>
  );
}

export default Topbar;