import styled from "styled-components";
import TenantLogo from "../TenantLogo.jsx";
import Badge from "../ui/Badge.jsx";
import Card from "../ui/Card.jsx";
import useBranding from "../../hooks/useBranding.js";
import useTenant from "../../hooks/useTenant.js";
import { buildTenantUrl } from "../../utils/buildTenantUrl.js";

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
`;

const Name = styled.h2`
  margin: 0;
  font-size: 1.25rem;
  color: #111827;
`;

const Slug = styled.p`
  margin: 2px 0 0;
  color: #6b7280;
`;

const Details = styled.dl`
  display: grid;
  grid-template-columns: 180px 1fr;
  gap: 12px 16px;
  margin: 0;
`;

const Term = styled.dt`
  color: #6b7280;
`;

const Definition = styled.dd`
  margin: 0;
  color: #111827;
  word-break: break-word;
`;

const Swatch = styled.span`
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 8px;
  vertical-align: middle;
  border: 1px solid #d1d5db;
  border-radius: 4px;
  background: ${({ $color }) => $color};
`;

function WorkspaceProfile() {
  const { tenant, tenantInfo } = useTenant();
  const { companyName, primaryColor, logoUrl } = useBranding();
  const name = companyName ?? tenant;
  const status = tenantInfo?.status;

  return (
    <Card>
      <Header>
        <TenantLogo name={name} logoUrl={logoUrl} size={64} />
        <div>
          <Name>{name}</Name>
          <Slug>{tenant}</Slug>
        </div>
      </Header>

      <Details>
        <Term>Workspace address</Term>
        <Definition>{buildTenantUrl(tenant, "/")}</Definition>

        <Term>Status</Term>
        <Definition>
          {status ? (
            <Badge tone={status === "active" ? "success" : "warning"}>{status}</Badge>
          ) : (
            "Unknown"
          )}
        </Definition>

        <Term>Brand colour</Term>
        <Definition>
          <Swatch $color={primaryColor} />
          {primaryColor}
        </Definition>

        <Term>Logo</Term>
        <Definition>{logoUrl ? "Custom logo" : "Using company initials"}</Definition>
      </Details>
    </Card>
  );
}

export default WorkspaceProfile;