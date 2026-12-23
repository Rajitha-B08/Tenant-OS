import styled from "styled-components";

const Wrapper = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
`;

const Title = styled.h1`
  margin: 0;
  font-size: 1.5rem;
  color: #111827;
`;

const Description = styled.p`
  margin: 4px 0 0;
  color: #6b7280;
`;

function PageHeader({ title, description, action }) {
  return (
    <Wrapper>
      <div>
        <Title>{title}</Title>
        {description && <Description>{description}</Description>}
      </div>
      {action}
    </Wrapper>
  );
}

export default PageHeader;