import styled, { css } from "styled-components";

const variants = {
  primary: css`
    background: var(--color-primary);
    color: var(--color-on-primary);
    border: 1px solid var(--color-primary);

    &:hover:not(:disabled) {
      background: var(--color-primary-hover);
    }
  `,
  secondary: css`
    background: #ffffff;
    color: #111827;
    border: 1px solid #d1d5db;

    &:hover:not(:disabled) {
      background: #f9fafb;
    }
  `,
  danger: css`
    background: #dc2626;
    color: #ffffff;
    border: 1px solid #dc2626;

    &:hover:not(:disabled) {
      background: #b91c1c;
    }
  `,
};

const StyledButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  ${({ $variant }) => variants[$variant]}

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

function Button({ variant = "primary", type = "button", ...props }) {
  return <StyledButton $variant={variant} type={type} {...props} />;
}

export default Button;