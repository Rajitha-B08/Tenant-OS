import styled from "styled-components";

const Wrapper = styled.div`
  padding: 40px 24px;
  text-align: center;
  color: #6b7280;
`;

const Title = styled.h3`
  margin: 0 0 4px;
  color: #111827;
`;

const Description = styled.p`
  margin: 0;
`;

const Action = styled.div`
  margin-top: 16px;
`;

function EmptyState({ title, description, action }) {
  return (
    <Wrapper>
      <Title>{title}</Title>
      {description && <Description>{description}</Description>}
      {action && <Action>{action}</Action>}
    </Wrapper>
  );
}

export default EmptyState;