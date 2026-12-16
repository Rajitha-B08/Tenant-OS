import styled from "styled-components";
import useSubdomain from "../hooks/useSubdomain.js";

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

const TenantBadge = styled.span`
  padding: 4px 12px;
  border-radius: 999px;
  background: #e0e7ff;
  color: #3730a3;
  font-size: 0.875rem;
  font-weight: 600;
`;

function Topbar() {
  const tenant = useSubdomain();

  return (
    <Bar>
      <Title>Workspace</Title>
      <TenantBadge>{tenant ?? "No tenant"}</TenantBadge>
    </Bar>
  );
}

export default Topbar;