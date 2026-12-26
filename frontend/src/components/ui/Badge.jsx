import styled, { css } from "styled-components";

const tones = {
  neutral: css`
    background: #f3f4f6;
    color: #374151;
  `,
  success: css`
    background: #dcfce7;
    color: #166534;
  `,
  warning: css`
    background: #fef3c7;
    color: #92400e;
  `,
  danger: css`
    background: #fee2e2;
    color: #991b1b;
  `,
  brand: css`
    background: var(--color-primary);
    color: var(--color-on-primary);
  `,
};

const Pill = styled.span`
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  ${({ $tone }) => tones[$tone]}
`;

function Badge({ tone = "neutral", children }) {
  return <Pill $tone={tone}>{children}</Pill>;
}

export default Badge;