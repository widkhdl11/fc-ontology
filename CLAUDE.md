## 컨벤션

- 라이브러리를 설치할 때는 pnpm add를 사용하세요. package.json에 패키지를 직접 작성해서 추가하지 마세요.
- Neon Postgres 연결 문자열은 저장소 루트의 .env 파일 내 DATABASE_URL에 있습니다.
- 우리는 Node 22 이상을 사용하며, tsx 없이 .ts 파일을 네이티브로 실행할 수 있습니다. node --env-file=.env <file>.ts 방식으로요.
- Kysely는 오직 런타임 쿼리 빌더로만 사용합니다. SQL의 타입을 안전하게 조립해서 쿼리를 날리는 용도로만 쓰이고, 마이그레이션이나 스키마 관리 도구로는 사용하지 않습니다. 스키마 변경은 전무 .sql 파일로 작성하고 'pnpm run-sql'으로 동작시킵니다. -인스턴스 테이블의 primary keys는 UUID나 Serial integets가 아닌 TEXT타입이고 도메인 의미를 담아서 넣습니다. 예시 - 'T-12', 'REC-LAGER-V3'
- Neon project name:'fc-ontology' (rough-leaf-97913702)
- .env에 변수를 추가할 때는 파일을 편집하지 말고 echo 'KEY=VALUE' >> .env를 사용하세요. 파일을 편집하면 diff에 기존 시크릿이 노출되고, 툴 호출을 통해 전달됩니다.
- 온톨로지 서버의 시계는 시스템 레벨 override 날짜인 COURSE_NOW에 고정되어 있습니다. 프로세스의 현재 시각은 강의의 서사상 날짜에서 시작하여 그 시점부터 흘러갑니다.
- Run agent files with the project root .env file.
- 액션은 두 개의 반쪽으로 이루어진다: apps/ontology/src/actions/...에 있는 핸들러와, 그 액션의 parameter_schema(JSON Schema)를 담고 있는 action_type 메타데이터 행이다. invoke 라우트는 이 메타데이터를 읽어서 검증하고 dispatch하므로, 행이 없는 핸들러는 도달할 수 없으며 그 감사 쓰기(audit write)도 실패한다. 둘을 함께 추가하고, 메타데이터 INSERT는 (읽기 전용인 Neon MCP가 아니라) run-sql로 적용하는 임시 SQL 파일을 통해 수행하며, 스키마와 핸들러의 파라미터를 계속 동기화 상태로 유지하라.
