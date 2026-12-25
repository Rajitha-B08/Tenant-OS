import { useState } from "react";
import WorkspaceProfile from "../components/settings/WorkspaceProfile.jsx";
import Alert from "../components/ui/Alert.jsx";
import PageHeader from "../components/ui/PageHeader.jsx";
import Tabs from "../components/ui/Tabs.jsx";

const tabs = [
  { key: "workspace", label: "Workspace" },
  { key: "company", label: "Company settings" },
];

function Settings() {
  const [activeTab, setActiveTab] = useState("workspace");

  return (
    <div>
      <PageHeader title="Settings" description="Your workspace profile and branding." />
      <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />

      {activeTab === "workspace" && <WorkspaceProfile />}

      {activeTab === "company" && (
        <Alert tone="info">
          Editing the company name, logo and brand colour will be available here once the
          settings API is connected.
        </Alert>
      )}
    </div>
  );
}

export default Settings;