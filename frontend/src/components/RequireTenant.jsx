import { Link, Navigate, Outlet } from "react-router-dom";
import styled from "styled-components";
import Alert from "./ui/Alert.jsx";
import Button from "./ui/Button.jsx";
import LoadingState from "./ui/LoadingState.jsx";
import useTenant from "../hooks/useTenant.js";

const Center = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  text-align: center;
`;

const Message = styled.div`
  width: 100%;
  max-width: 420px;
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
`;

function RequireTenant() {
  const { hasTenant, loading, error, retry } = useTenant();

  if (!hasTenant) {
    return <Navigate to="/select-tenant" replace />;
  }

  if (loading) {
    return (
      <Center>
        <LoadingState message="Loading your workspace..." />
      </Center>
    );
  }

  if (error) {
    return (
      <Center>
        <Message>
          <Alert tone="error">{error.message}</Alert>
        </Message>
        <Actions>
          {error.retryable && <Button onClick={retry}>Try again</Button>}
          <Link to="/select-tenant">Choose another workspace</Link>
        </Actions>
      </Center>
    );
  }

  return <Outlet />;
}

export default RequireTenant;