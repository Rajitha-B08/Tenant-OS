import { Outlet } from "react-router-dom";
import styled from "styled-components";
import Sidebar from "../components/Sidebar.jsx";
import Topbar from "../components/Topbar.jsx";

const Shell = styled.div`
  display: flex;
  min-height: 100vh;
`;

const Content = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-page-bg, #f3f4f6);
`;

const Main = styled.main`
  flex: 1;
  padding: 24px;
`;

function DashboardLayout() {
  return (
    <Shell>
      <Sidebar />
      <Content>
        <Topbar />
        <Main>
          <Outlet />
        </Main>
      </Content>
    </Shell>
  );
}

export default DashboardLayout;