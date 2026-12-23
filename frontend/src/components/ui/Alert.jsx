import styled, { css } from "styled-components";

const tones = {
  error: css`
    background: #fef2f2;
    border-color: #fecaca;
    color: #991b1b;
  `,
  success: css`
    background: #f0fdf4;
    border-color: #bbf7d0;
    color: #166534;
  `,
  info: css`
    background: #eff6ff;
    border-color: #bfdbfe;
    color: #1e40af;
  `,
};

const Box = styled.div`
  padding: 12px 16px;
  border: 1px solid;
  border-radius: 8px;
  font-size: 0.9rem;
  ${({ $tone }) => tones[$tone]}
`;

function Alert({ tone = "info", children }) {
  return (
    <Box $tone={tone} role={tone === "error" ? "alert" : "status"}>
      {children}
    </Box>
  );
}

export default Alert;