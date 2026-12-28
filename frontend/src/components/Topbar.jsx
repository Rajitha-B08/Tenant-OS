import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import TenantSwitcher from "./TenantSwitcher.jsx";
import Button from "./ui/Button.jsx";
import useAuth from "../hooks/useAuth.js";

const Bar = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 64px;
  padding: 0 24px;
  background: #ffffff;
  border-bottom: 1px solid #e5e7eb;
`;

const Title = styled.span`
  font-weight: 600;
  color: #111827;
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const Identity = styled.span`
  color: #4b5563;
  font-size: 0.875rem;
`;

function Topbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <Bar>
      <Title>Workspace</Title>
      <Actions>
        <TenantSwitcher />
        <Identity>{user?.name ?? user?.email ?? ""}</Identity>
        <Button variant="secondary" onClick={handleLogout}>
          Log out
        </Button>
      </Actions>
    </Bar>
  );
}

export default Topbar;