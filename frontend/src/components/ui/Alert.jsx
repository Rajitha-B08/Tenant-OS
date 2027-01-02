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
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid;
  border-radius: 8px;
  font-size: 0.9rem;
  ${({ $tone }) => tones[$tone]}
`;

const Content = styled.div`
  flex: 1;
`;

const CloseButton = styled.button`
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.7;

  &:hover {
    opacity: 1;
  }
`;

// onClose is optional. When it is given, the alert shows a close button.
function Alert({ tone = "info", children, onClose }) {
  return (
    <Box $tone={tone} role={tone === "error" ? "alert" : "status"}>
      <Content>{children}</Content>
      {onClose && (
        <CloseButton type="button" aria-label="Dismiss" onClick={onClose}>
          &times;
        </CloseButton>
      )}
    </Box>
  );
}

export default Alert;