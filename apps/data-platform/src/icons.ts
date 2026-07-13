import type { IconName } from "@blueprintjs/icons";

// property.data_type → 데이터 타입 아이콘.
export function dataTypeIcon(dataType: string | null): IconName {
  switch (dataType) {
    case "text":
      return "citation";
    case "numeric":
    case "integer":
      return "numerical";
    case "timestamptz":
      return "calendar";
    case "boolean":
      return "segmented-control";
    case "jsonb":
      return "code";
    case "text[]":
      return "array";
    default:
      return "property";
  }
}

// 오브젝트 타입 api_name → 대표 아이콘.
const OBJECT_TYPE_ICONS: Record<string, IconName> = {
  tank: "database",
  line: "flows",
  batch: "layers",
  bottlingRun: "box",
  maintenanceLog: "wrench",
  operator: "person",
  recipe: "book",
  qualityTest: "lab-test",
};

export function objectTypeIcon(apiName: string): IconName {
  return OBJECT_TYPE_ICONS[apiName] ?? "cube";
}
