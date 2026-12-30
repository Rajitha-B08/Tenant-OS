import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import TenantLogo from "./TenantLogo.jsx";
import Button from "./ui/Button.jsx";
import useBranding from "../hooks/useBranding.js";
import useTenant from "../hooks/useTenant.js";
import { buildTenantUrl } from "../utils/buildTenantUrl.js";
import { BASE_DOMAIN, isValidTenantName } from "../utils/getSubdomain.js";

const Wrapper = styled.div`
  position: relative;
`;

const Trigger = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 240px;
  padding: 6px 12px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: #ffffff;
  color: #111827;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: #f9fafb;
  }
`;

const TriggerName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Menu = styled.div`
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 50;
  width: 300px;
  padding: 16px;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.12);
`;

const Label = styled.p`
  margin: 0 0 8px;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #6b7280;
`;

const Current = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid #e5e7eb;
`;

const CurrentText = styled.div`
  min-width: 0;
`;

const CurrentName = styled.p`
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: #111827;
`;

const CurrentSlug = styled.p`
  margin: 0;
  font-size: 0.85rem;
  color: #6b7280;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 8px;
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
  padding: 8px 10px;
  border: 0;
  outline: none;
  font-size: 0.9rem;
`;

const Suffix = styled.span`
  display: flex;
  align-items: center;
  padding: 0 10px;
  background: #f9fafb;
  color: #6b7280;
  font-size: 0.85rem;
`;

const ErrorText = styled.p`
  margin: 0;
  color: #dc2626;
  font-size: 0.8rem;
`;

function TenantSwitcher() {
  const { tenant } = useTenant();
  const { companyName, logoUrl } = useBranding();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const wrapperRef = useRef(null);

  const displayName = companyName ?? tenant;

  // Close the menu when the user clicks outside it or presses Escape
  useEffect(() => {
    if (!open) return undefined;

    const handleClick = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const target = name.trim().toLowerCase();

    if (!isValidTenantName(target)) {
      setError("Use letters, numbers and hyphens, at least 3 characters.");
      return;
    }

    if (target === tenant) {
      setName("");
      setOpen(false);
      return;
    }

    // Each tenant has its own address, so switching means opening the other tenant
    window.location.href = buildTenantUrl(target, "/");
  };

  return (
    <Wrapper ref={wrapperRef}>
      <Trigger
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <TenantLogo name={displayName} logoUrl={logoUrl} size={24} />
        <TriggerName>{displayName}</TriggerName>
        <span aria-hidden="true">&#9662;</span>
      </Trigger>

      {open && (
        <Menu>
          <Label>Current workspace</Label>
          <Current>
            <TenantLogo name={displayName} logoUrl={logoUrl} size={40} />
            <CurrentText>
              <CurrentName>{displayName}</CurrentName>
              <CurrentSlug>{tenant}</CurrentSlug>
            </CurrentText>
          </Current>

          <Label>Switch workspace</Label>
          <Form onSubmit={handleSubmit}>
            <InputRow>
              <Input
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }}
                placeholder="workspace-name"
                aria-label="Workspace name"
              />
              <Suffix>.{BASE_DOMAIN}</Suffix>
            </InputRow>
            {error && <ErrorText>{error}</ErrorText>}
            <Button type="submit">Switch</Button>
          </Form>
        </Menu>
      )}
    </Wrapper>
  );
}

export default TenantSwitcher;