import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import Button from "./ui/Button.jsx";
import useAuth from "../hooks/useAuth.js";
import useTenant from "../hooks/useTenant.js";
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

const TenantBadge = styled.span`
  padding: 4px 12px;
  border-radius: 999px;
  background: #e0e7ff;
  color: #3730a3;
  font-size: 0.875rem;
  font-weight: 600;
`;

const LogoutButton = styled.button`
  border: 1px solid #d1d5db;
  border-radius: 6px;
  background: #ffffff;
  color: #374151;
  padding: 7px 12px;
  font: inherit;
  cursor: pointer;

  &:hover { background: #f3f4f6; }
`;

function Topbar() {
  const { tenant } = useTenant();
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
        <Identity>{user?.name ?? user?.email ?? ""}</Identity>
        <TenantBadge>{tenant ?? "No tenant"}</TenantBadge>
        <LogoutButton type="button" onClick={handleLogout}>Log out</LogoutButton>
      </Actions>
    </Bar>
  );
}

export default Topbar;
