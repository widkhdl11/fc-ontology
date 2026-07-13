import { useCallback, useEffect, useState } from "react";
import { listTypes } from "../api.ts";
import { InstanceBrowser } from "../components/InstanceBrowser.tsx";
import { ObjectDetail } from "../components/ObjectDetail.tsx";
import { ObjectTypeRail } from "../components/ObjectTypeRail.tsx";
import type { ObjectType } from "../types.ts";

interface StackEntry {
  type: string;
  id: string;
}

export function ObjectExplorer() {
  const [types, setTypes] = useState<ObjectType[]>([]);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  // 오브젝트 상세 네비게이션 스택 (top = 현재 상세). 비어 있으면 인스턴스 목록.
  const [stack, setStack] = useState<StackEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listTypes()
      .then((res) => {
        setTypes(res.types);
        setSelectedType((cur) => cur ?? res.types[0]?.api_name ?? null);
      })
      .catch((e: unknown) => setError((e as Error).message));
  }, []);

  // 레일에서 타입 선택 → 해당 타입의 인스턴스 목록으로.
  const selectType = useCallback((apiName: string) => {
    setSelectedType(apiName);
    setStack([]);
  }, []);

  // 목록 행 클릭 → 상세로 (스택 초기화).
  const openInstance = useCallback(
    (type: string, id: string) => setStack([{ type, id }]),
    [],
  );

  // 링크 클릭 → 상세 push.
  const pushLink = useCallback(
    (type: string, id: string) => setStack((s) => [...s, { type, id }]),
    [],
  );

  // 뒤로 → 스택 pop (비면 목록).
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  const current = stack[stack.length - 1];

  return (
    <div className="oe">
      <ObjectTypeRail
        types={types}
        selected={selectedType}
        onSelect={selectType}
      />
      <div className="oe-content">
        {error ? (
          <div className="oe-center">{error}</div>
        ) : current ? (
          <ObjectDetail
            key={`${current.type}/${current.id}/${stack.length}`}
            type={current.type}
            id={current.id}
            canBack
            onBack={back}
            onOpenLink={pushLink}
          />
        ) : selectedType ? (
          <InstanceBrowser
            allTypes={types}
            selectedType={selectedType}
            onOpen={openInstance}
          />
        ) : (
          <div className="oe-center">Select an object type</div>
        )}
      </div>
    </div>
  );
}
