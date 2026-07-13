import {
  Button,
  HTMLTable,
  Icon,
  InputGroup,
  Spinner,
  Switch,
  Tag,
} from "@blueprintjs/core";
import { useEffect, useMemo, useState } from "react";
import { getInstances, getTypeBundle } from "../api.ts";
import { objectTypeIcon } from "../icons.ts";
import type { ObjectType } from "../types.ts";

interface Props {
  allTypes: ObjectType[];
  selectedType: string;
  onOpen: (type: string, id: string) => void;
}

interface TypeData {
  objectType: ObjectType;
  titleKey: string;
  titleLabel: string;
  pkKey: string;
  hasStatus: boolean;
  // 검색 대상 property api_name 목록 (boolean 은 제외).
  searchable: string[];
  rows: Record<string, unknown>[];
}

async function loadTypeData(type: string): Promise<TypeData> {
  const [bundle, list] = await Promise.all([
    getTypeBundle(type),
    getInstances(type),
  ]);
  const titleProp = bundle.properties.find((p) => p.is_title);
  const pkProp = bundle.properties.find((p) => p.is_primary_key);
  return {
    objectType: bundle.objectType,
    titleKey: titleProp?.api_name ?? "id",
    titleLabel: titleProp?.name ?? "Title",
    pkKey: pkProp?.api_name ?? "id",
    hasStatus: bundle.properties.some((p) => p.api_name === "status"),
    searchable: bundle.properties
      .filter((p) => p.data_type !== "boolean")
      .map((p) => p.api_name),
    rows: list.items,
  };
}

// 값이 검색어를 포함하는지 (대소문자 무시). 배열/객체도 문자열화해 검사.
function valueContains(value: unknown, q: string): boolean {
  if (value === null || value === undefined) return false;
  let s: string;
  if (Array.isArray(value)) s = value.join(" ");
  else if (typeof value === "object") s = JSON.stringify(value);
  else s = String(value);
  return s.toLowerCase().includes(q);
}

function rowMatches(
  row: Record<string, unknown>,
  searchable: string[],
  q: string,
): boolean {
  return searchable.some((key) => valueContains(row[key], q));
}

function TypeTable({
  td,
  rows,
  onOpen,
}: {
  td: TypeData;
  rows: Record<string, unknown>[];
  onOpen: (type: string, id: string) => void;
}) {
  return (
    <div className="oe-typegroup">
      <div className="oe-list-head">
        <div className="oma-type-icon">
          <Icon icon={objectTypeIcon(td.objectType.api_name)} size={22} />
        </div>
        <div>
          <div className="oma-title">{td.objectType.name}</div>
          <div className="oma-subtitle">
            {rows.length} {rows.length === 1 ? "object" : "objects"}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="oma-empty">No matches</div>
      ) : (
        <HTMLTable interactive striped className="oe-table">
          <thead>
            <tr>
              <th>{td.titleLabel}</th>
              {td.hasStatus && <th>Status</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const id = String(row[td.pkKey] ?? "");
              return (
                <tr
                  key={id || i}
                  onClick={() => onOpen(td.objectType.api_name, id)}
                >
                  <td>
                    <span className="oe-cell-title">
                      <Icon
                        icon={objectTypeIcon(td.objectType.api_name)}
                        size={14}
                        color="#5f6b7c"
                      />
                      {String(row[td.titleKey] ?? id)}
                    </span>
                  </td>
                  {td.hasStatus && (
                    <td>
                      {row.status != null ? (
                        <Tag minimal round>
                          {String(row.status)}
                        </Tag>
                      ) : (
                        <span className="oe-muted">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </HTMLTable>
      )}
    </div>
  );
}

export function InstanceBrowser({ allTypes, selectedType, onOpen }: Props) {
  const [query, setQuery] = useState("");
  const [searchAll, setSearchAll] = useState(false);
  const [single, setSingle] = useState<TypeData | null>(null);
  const [all, setAll] = useState<TypeData[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 선택 타입 데이터 로드.
  useEffect(() => {
    setSingle(null);
    setError(null);
    loadTypeData(selectedType)
      .then(setSingle)
      .catch((e: unknown) => setError((e as Error).message));
  }, [selectedType]);

  // "모든 타입 검색" 켤 때 전체 타입 데이터 로드 (1회 캐시).
  useEffect(() => {
    if (!searchAll || all) return;
    Promise.all(allTypes.map((t) => loadTypeData(t.api_name)))
      .then(setAll)
      .catch((e: unknown) => setError((e as Error).message));
  }, [searchAll, all, allTypes]);

  const q = query.trim().toLowerCase();

  const singleRows = useMemo(() => {
    if (!single) return [];
    return q === ""
      ? single.rows
      : single.rows.filter((r) => rowMatches(r, single.searchable, q));
  }, [single, q]);

  const allGroups = useMemo(() => {
    if (!all) return [];
    return all
      .map((td) => ({
        td,
        rows:
          q === "" ? td.rows : td.rows.filter((r) => rowMatches(r, td.searchable, q)),
      }))
      // 검색어가 있으면 매칭 없는 타입은 숨긴다.
      .filter((g) => q === "" || g.rows.length > 0);
  }, [all, q]);

  const searchBar = (
    <div className="oe-searchbar">
      <InputGroup
        className="oe-search-input"
        leftIcon="search"
        placeholder={
          searchAll ? "Search all object types…" : "Search instances…"
        }
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        rightElement={
          query ? (
            <Button
              minimal
              icon="cross"
              aria-label="Clear"
              onClick={() => setQuery("")}
            />
          ) : undefined
        }
      />
      <Switch
        className="oe-search-toggle"
        checked={searchAll}
        label="Search all types"
        onChange={(e) => setSearchAll(e.currentTarget.checked)}
      />
    </div>
  );

  return (
    <div className="oe-content-inner">
      {searchBar}

      {error ? (
        <div className="oe-center">{error}</div>
      ) : searchAll ? (
        !all ? (
          <div className="oe-center">
            <Spinner />
          </div>
        ) : allGroups.length === 0 ? (
          <div className="oma-empty">No matches across all types</div>
        ) : (
          allGroups.map((g) => (
            <TypeTable
              key={g.td.objectType.api_name}
              td={g.td}
              rows={g.rows}
              onOpen={onOpen}
            />
          ))
        )
      ) : !single ? (
        <div className="oe-center">
          <Spinner />
        </div>
      ) : (
        <TypeTable td={single} rows={singleRows} onOpen={onOpen} />
      )}
    </div>
  );
}
