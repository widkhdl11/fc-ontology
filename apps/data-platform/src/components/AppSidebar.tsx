import { Icon, Tooltip } from "@blueprintjs/core";
import type { IconName } from "@blueprintjs/icons";

export type AppId = "om" | "oe" | "biw";

interface AppDef {
  id: AppId;
  label: string;
  icon: IconName;
}

const APPS: AppDef[] = [
  { id: "om", label: "Ontology Manager", icon: "cube" },
  { id: "oe", label: "Object Explorer", icon: "search-template" },
  { id: "biw", label: "Batch Investigation", icon: "dashboard" },
];

interface Props {
  active: AppId;
  onSelect: (id: AppId) => void;
}

// 앱 전환용 얇은 좌측 사이드바.
export function AppSidebar({ active, onSelect }: Props) {
  return (
    <div className="app-sidebar">
      {APPS.map((app) => (
        <Tooltip key={app.id} content={app.label} placement="right" minimal>
          <button
            type="button"
            className={`app-sidebar-btn${app.id === active ? " active" : ""}`}
            onClick={() => onSelect(app.id)}
            aria-label={app.label}
          >
            <Icon icon={app.icon} size={20} />
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
