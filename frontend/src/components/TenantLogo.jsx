import { useState } from "react";
import styled from "styled-components";

const Image = styled.img`
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  flex-shrink: 0;
  border-radius: 8px;
  object-fit: contain;
  background: #ffffff;
`;

const Initials = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  flex-shrink: 0;
  border-radius: 8px;
  background: var(--color-primary);
  color: var(--color-on-primary);
  font-size: ${({ $size }) => Math.round($size * 0.4)}px;
  font-weight: 700;
`;

function getInitials(name) {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) return "T";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();

  return (words[0][0] + words[1][0]).toUpperCase();
}

// Shows the tenant logo, or the company initials when there is no logo or it fails to load
function TenantLogo({ name, logoUrl, size = 36 }) {
  const [failedUrl, setFailedUrl] = useState(null);

  if (logoUrl && failedUrl !== logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt={`${name} logo`}
        $size={size}
        onError={() => setFailedUrl(logoUrl)}
      />
    );
  }

  return (
    <Initials $size={size} aria-hidden="true">
      {getInitials(name)}
    </Initials>
  );
}

export default TenantLogo;