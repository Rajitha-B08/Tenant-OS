import styled, { keyframes } from "styled-components";

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`;

const Circle = styled.span`
  width: 20px;
  height: 20px;
  border: 3px solid #e5e7eb;
  border-top-color: #2563eb;
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`;

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px;
  color: #6b7280;
`;

function LoadingState({ message = "Loading..." }) {
  return (
    <Wrapper role="status">
      <Circle aria-hidden="true" />
      {message}
    </Wrapper>
  );
}

export default LoadingState;