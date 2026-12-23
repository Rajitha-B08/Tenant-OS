import styled from "styled-components";
import Card from "./Card.jsx";

const Label = styled.p`
  margin: 0;
  color: #6b7280;
  font-size: 0.875rem;
`;

const Value = styled.p`
  margin: 8px 0 0;
  font-size: 1.75rem;
  font-weight: 700;
  color: #111827;
`;

const Hint = styled.p`
  margin: 4px 0 0;
  color: #9ca3af;
  font-size: 0.8rem;
`;

function StatCard({ label, value, hint }) {
  return (
    <Card>
      <Label>{label}</Label>
      <Value>{value}</Value>
      {hint && <Hint>{hint}</Hint>}
    </Card>
  );
}

export default StatCard;