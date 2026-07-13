// 온톨로지(Hono) 서버의 베이스 URL — 단일 출처.
//
// 에이전트 툴(getObject/queryObjects)의 fetch 대상이자, runAgent 가 설치하는
// x-caller-identity 인터셉터가 매칭하는 접두사이기도 하다. 둘이 같은 값을 봐야
// 헤더가 실제 온톨로지 요청에만 정확히 붙는다.
export const ONTOLOGY_URL =
  process.env.ONTOLOGY_URL ?? "http://localhost:3000";
