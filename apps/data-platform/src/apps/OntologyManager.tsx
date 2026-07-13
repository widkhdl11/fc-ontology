import { Spinner } from "@blueprintjs/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getTypeBundle, listTypes, patchType } from "../api.ts";
import { ObjectTypeDetail } from "../components/ObjectTypeDetail.tsx";
import { ObjectTypeRail } from "../components/ObjectTypeRail.tsx";
import type { ObjectType, TypeBundle } from "../types.ts";

export function OntologyManager() {
  const [types, setTypes] = useState<ObjectType[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [bundle, setBundle] = useState<TypeBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 최초 로드: 타입 목록. 첫 타입을 선택한다.
  useEffect(() => {
    listTypes()
      .then((res) => {
        setTypes(res.types);
        setSelected((cur) => cur ?? res.types[0]?.api_name ?? null);
      })
      .catch((e: unknown) => setError((e as Error).message));
  }, []);

  // 선택 변경 시 번들 로드.
  useEffect(() => {
    if (!selected) return;
    setBundle(null);
    getTypeBundle(selected)
      .then(setBundle)
      .catch((e: unknown) => setError((e as Error).message));
  }, [selected]);

  const typeById = useMemo(
    () => new Map(types.map((t) => [t.id, t])),
    [types],
  );

  const handlePatch = useCallback(
    (patch: { name?: string; description?: string | null }) => {
      if (!selected) return;
      patchType(selected, patch)
        .then((updated) => {
          // 번들의 object_type 갱신 (instanceCount 는 보존).
          setBundle((prev) =>
            prev
              ? {
                  ...prev,
                  objectType: {
                    ...updated,
                    instanceCount: prev.objectType.instanceCount,
                  },
                }
              : prev,
          );
          // 레일 목록도 갱신 (표시명 변경 반영).
          setTypes((prev) =>
            prev.map((t) =>
              t.api_name === updated.api_name
                ? { ...t, name: updated.name, description: updated.description }
                : t,
            ),
          );
        })
        .catch((e: unknown) => setError((e as Error).message));
    },
    [selected],
  );

  return (
    <div className="oma">
      <ObjectTypeRail types={types} selected={selected} onSelect={setSelected} />
      <div className="oma-main">
        {error ? (
          <div className="oma-center">{error}</div>
        ) : bundle ? (
          <ObjectTypeDetail
            key={bundle.objectType.api_name}
            bundle={bundle}
            typeById={typeById}
            onPatch={handlePatch}
          />
        ) : (
          <div className="oma-center">
            <Spinner />
          </div>
        )}
      </div>
    </div>
  );
}
