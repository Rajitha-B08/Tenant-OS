import { Outlet } from "react-router-dom";
import styled from "styled-components";
import TenantLogo from "../components/TenantLogo.jsx";
import useBranding from "../hooks/useBranding.js";

const Wrapper = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #f3f4f6;
`;

const Card = styled.div`
  width: 100%;
  max-width: 420px;
  padding: 32px;
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
`;

const Brand = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-bottom: 24px;
  font-size: 1.25rem;
  font-weight: 700;
`;

function AuthLayout() {
  const { companyName, logoUrl } = useBranding();

  return (
    <Wrapper>
      <Card>
        <Brand>
          {companyName && <TenantLogo name={companyName} logoUrl={logoUrl} />}
          <span>{companyName ?? "TenantOS"}</span>
        </Brand>
        <Outlet />
      </Card>
    </Wrapper>
  );
}

export default AuthLayout;