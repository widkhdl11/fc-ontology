import type { Kysely } from "kysely";
import type { ActionTypeRow, Database, ObjectTypeRow } from "../db.ts";
import type { InstanceSchema } from "../ontology.ts";

// 액션 핸들러가 받는 실행 컨텍스트.
export interface ActionContext {
  db: Kysely<Database>;
  schema: InstanceSchema;
  objectType: ObjectTypeRow;
  action: ActionTypeRow;
  actor: string;
}

export interface ActionInput<Instance, Params> {
  // 액션이 호출된 대상 인스턴스(원본 datasource 컬럼 형태).
  instance: Instance;
  // cfworker/json-schema 로 이미 형태 검증된 파라미터.
  params: Params;
  ctx: ActionContext;
}

// 핸들러 타입. 구현부에서는 Instance/Params/Result 를 구체 타입으로 지정한다.
export type ActionHandler<
  Instance = Record<string, unknown>,
  Params = Record<string, unknown>,
  Result = unknown,
> = (input: ActionInput<Instance, Params>) => Promise<Result>;

// 서로 다른 구체 타입의 핸들러들을 한 맵에 담기 위한 느슨한 별칭.
// (함수 인자는 반공변이라 구체 핸들러를 좁은 타입 슬롯에 그대로 넣을 수 없으므로
//  레지스트리 슬롯만 any 로 두고, 구현부는 온전히 타입 지정한다.)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyActionHandler = ActionHandler<any, any, any>;

// 비즈니스 규칙 위반 등 "클라이언트 잘못"인 오류. 라우트가 422 로 매핑한다.
export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}
