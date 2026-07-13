import { Icon, Menu, MenuItem, Tag } from "@blueprintjs/core";
import { objectTypeIcon } from "../icons.ts";
import type { ObjectType } from "../types.ts";

interface Props {
  types: ObjectType[];
  selected: string | null;
  onSelect: (apiName: string) => void;
}

// 좌측 레일 — 전체 오브젝트 타입 목록 (표시명 + 인스턴스 개수). 클릭 시 선택.
export function ObjectTypeRail({ types, selected, onSelect }: Props) {
  return (
    <div className="oma-rail">
      <div className="oma-rail-head">
        <Icon icon="cube" color="#5f6b7c" />
        <span className="oma-rail-title">Object types</span>
        <Tag round minimal>
          {types.length}
        </Tag>
      </div>
      <div className="oma-rail-list">
        <Menu large>
          {types.map((t) => (
            <MenuItem
              key={t.api_name}
              icon={objectTypeIcon(t.api_name)}
              text={t.name}
              active={t.api_name === selected}
              onClick={() => onSelect(t.api_name)}
              labelElement={
                <Tag round minimal>
                  {t.instanceCount ?? 0}
                </Tag>
              }
            />
          ))}
        </Menu>
      </div>
    </div>
  );
}
