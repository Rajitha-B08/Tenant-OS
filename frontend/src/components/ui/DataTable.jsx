import styled, { css } from "styled-components";
import EmptyState from "./EmptyState.jsx";
import LoadingState from "./LoadingState.jsx";

const Scroll = styled.div`
  overflow-x: auto;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
`;

const Th = styled.th`
  padding: 12px 16px;
  text-align: left;
  white-space: nowrap;
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #6b7280;
  border-bottom: 1px solid #e5e7eb;
`;

const Td = styled.td`
  padding: 12px 16px;
  color: #111827;
  border-bottom: 1px solid #f3f4f6;
`;

const Row = styled.tr`
  &:last-child td {
    border-bottom: 0;
  }

  &:hover td {
    background: #f9fafb;
  }

  ${({ $highlight }) =>
    $highlight &&
    css`
      td {
        background: color-mix(in srgb, var(--color-primary) 12%, #ffffff);
      }

      &:hover td {
        background: color-mix(in srgb, var(--color-primary) 16%, #ffffff);
      }
    `}
`;

// columns: [{ key, header, render? }]  rows: array of objects
// highlightRow(row) is optional: rows for which it returns true get a soft brand background
function DataTable({
  columns,
  rows,
  rowKey = "id",
  loading = false,
  loadingMessage = "Loading...",
  emptyTitle = "Nothing here yet",
  emptyDescription,
  emptyAction,
  highlightRow,
}) {
  if (loading) {
    return <LoadingState message={loadingMessage} />;
  }

  if (!rows || rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <Scroll>
      <Table>
        <thead>
          <tr>
            {columns.map((column) => (
              <Th key={column.key}>{column.header}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row key={row[rowKey]} $highlight={highlightRow ? highlightRow(row) : false}>
              {columns.map((column) => (
                <Td key={column.key}>
                  {column.render ? column.render(row) : row[column.key]}
                </Td>
              ))}
            </Row>
          ))}
        </tbody>
      </Table>
    </Scroll>
  );
}

export default DataTable;