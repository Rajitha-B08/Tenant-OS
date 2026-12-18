import { useState } from "react";
import styled from "styled-components";
import Button from "../components/ui/Button.jsx";
import { BASE_DOMAIN, isValidTenantName } from "../utils/getSubdomain.js";
import { buildTenantUrl } from "../utils/buildTenantUrl.js";

const Title = styled.h1`
  margin: 0 0 4px;
  font-size: 1.25rem;
  text-align: center;
`;

const Subtitle = styled.p`
  margin: 0 0 20px;
  text-align: center;
  color: #6b7280;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const InputRow = styled.div`
  display: flex;
  align-items: stretch;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  overflow: hidden;
`;

const Input = styled.input`
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 0;
  outline: none;
  font-size: 1rem;
`;

const Suffix = styled.span`
  display: flex;
  align-items: center;
  padding: 0 12px;
  background: #f9fafb;
  color: #6b7280;
  font-size: 0.9rem;
`;

const ErrorText = styled.p`
  margin: 0;
  color: #dc2626;
  font-size: 0.875rem;
`;

function SelectTenant() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    const tenantName = name.trim().toLowerCase();

    if (!isValidTenantName(tenantName)) {
      setError("Use only letters, numbers and hyphens, for example: acme");
      return;
    }

    window.location.href = buildTenantUrl(tenantName, "/login");
  };

  return (
    <div>
      <Title>Find your workspace</Title>
      <Subtitle>Enter your company's workspace name to continue.</Subtitle>

      <Form onSubmit={handleSubmit}>
        <InputRow>
          <Input
            id="tenant-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
            placeholder="company-name"
            autoFocus
          />
          <Suffix>.{BASE_DOMAIN}</Suffix>
        </InputRow>

        {error && <ErrorText>{error}</ErrorText>}

        <Button type="submit">Continue</Button>
      </Form>
    </div>
  );
}

export default SelectTenant;