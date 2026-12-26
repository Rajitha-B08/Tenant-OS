import styled from "styled-components";
import Button from "./ui/Button.jsx";
import useAuth from "../hooks/useAuth.js";
import useTenant from "../hooks/useTenant.js";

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

const TenantBadge = styled.span`
  padding: 4px 12px;
  border-radius: 999px;
  background: #e0e7ff;
  color: #3730a3;
  font-size: 0.875rem;
  font-weight: 600;
`;

const UserName = styled.span`
  color: #374151;
  font-size: 0.9rem;
`;

function Topbar() {
  const { tenant } = useTenant();
  const { user, logout } = useAuth();

  return (
    <Bar>
      <Title>Workspace</Title>
      <Right>
        <TenantBadge>{tenant ?? "No tenant"}</TenantBadge>
        {user && <UserName>{user.name}</UserName>}
        <Button variant="secondary" onClick={logout}>
          Log out
        </Button>
      </Right>
    </Bar>
  );
}

export default Topbar;