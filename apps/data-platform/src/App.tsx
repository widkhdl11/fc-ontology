import { useState } from "react";
import { AppSidebar, type AppId } from "./components/AppSidebar.tsx";
import { BatchWorkspace } from "./apps/BatchWorkspace.tsx";
import { ObjectExplorer } from "./apps/ObjectExplorer.tsx";
import { OntologyManager } from "./apps/OntologyManager.tsx";

export function App() {
  const [app, setApp] = useState<AppId>("om");

  return (
    <div className="app-shell">
      <AppSidebar active={app} onSelect={setApp} />
      {app === "om" ? (
        <OntologyManager />
      ) : app === "oe" ? (
        <ObjectExplorer />
      ) : (
        <BatchWorkspace />
      )}
    </div>
  );
}
