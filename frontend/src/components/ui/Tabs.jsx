import styled from "styled-components";

const List = styled.div`
  display: flex;
  gap: 4px;
  margin-bottom: 24px;
  border-bottom: 1px solid #e5e7eb;
`;

const Tab = styled.button`
  margin-bottom: -1px;
  padding: 10px 16px;
  border: 0;
  border-bottom: 2px solid ${({ $active }) => ($active ? "var(--color-primary)" : "transparent")};
  background: transparent;
  color: ${({ $active }) => ($active ? "#111827" : "#6b7280")};
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: #111827;
  }
`;

// tabs: [{ key, label }]
function Tabs({ tabs, active, onChange }) {
  return (
    <List role="tablist">
      {tabs.map((tab) => (
        <Tab
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.key === active}
          $active={tab.key === active}
          onClick={() => onChange(tab.key)}
        >
          {tab.label}
        </Tab>
      ))}
    </List>
  );
}

export default Tabs;