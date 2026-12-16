import { Outlet } from "react-router-dom";
import styled from "styled-components";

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

const Brand = styled.h2`
  margin: 0 0 24px;
  text-align: center;
`;

function AuthLayout() {
  return (
    <Wrapper>
      <Card>
        <Brand>TenantOS</Brand>
        <Outlet />
      </Card>
    </Wrapper>
  );
}

export default AuthLayout;