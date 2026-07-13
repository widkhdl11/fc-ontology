# `manufacturing` 스키마

발효/양조(라거) 제조 도메인의 Postgres 스키마. **두 개의 층**으로 구성된다.

1. **인스턴스 테이블 (instance tables)** — 실제 도메인 데이터. 탱크, 배치, 레시피 등.
2. **메타데이터 테이블 (metadata tables)** — 인스턴스 테이블을 _설명하는_ 온톨로지 층 (object_type, property, link, action_type, audit_log). Foundry식 3-식별자 패턴을 따른다.

메타데이터 층은 인스턴스 테이블의 구조를 데이터로 기술한다. 즉 `object_type` 한 행이 인스턴스 테이블 하나에 대응하고, `property` 행들이 그 컬럼들을 기술한다.

---

## 전역 규칙 (반드시 준수)

| 대상                     | 규칙                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| 인스턴스 테이블 PK       | **TEXT**. 도메인 ID를 그대로 담는다 (`T-12`, `REC-LAGER-V3`, `B-2105`). UUID·serial 금지         |
| 인스턴스 테이블 간 FK    | 위 TEXT PK를 참조하므로 FK 컬럼도 TEXT                                                           |
| 인스턴스 테이블 컬럼명   | `snake_case`                                                                                     |
| 메타데이터 테이블 PK     | **UUID** (`gen_random_uuid()` 등으로 생성)                                                       |
| 메타데이터 3-식별자      | `id`(UUID PK) · `api_name`(unique, 안정적 불변) · `name`(수정 가능, 표시용)                      |
| `api_name` 표기          | `camelCase`                                                                                      |
| `datasource_column` 표기 | `snake_case` (인스턴스 테이블의 실제 컬럼명과 일치)                                              |
| 스키마 변경              | Kysely 마이그레이션 금지. `.sql` 파일 작성 후 `pnpm run-sql`로 적용. 변경 시 이 문서도 같이 갱신 |

---

## 도메인 ID 접두사

| 접두사 | 대상   | 예시           |
| ------ | ------ | -------------- |
| `T-`   | tank   | `T-12`         |
| `B-`   | batch  | `B-2105`       |
| `REC-` | recipe | `REC-LAGER-V3` |

> 새 엔티티 타입을 추가할 때 접두사도 함께 정의할 것.

---

## 인스턴스 테이블

### `tank` — 발효 탱크

| 컬럼                | 타입        | 비고              |
| ------------------- | ----------- | ----------------- |
| id                  | text        | **PK**, **title** |
| name                | text        |                   |
| capacity            | numeric     | 용량              |
| status              | text        |                   |
| current_temperature | numeric     | 현재 온도         |
| commissioned_at     | timestamptz | 가동 개시 시점    |

### `line` — 병입 라인

| 컬럼            | 타입        | 비고              |
| --------------- | ----------- | ----------------- |
| id              | text        | **PK**, **title** |
| name            | text        |                   |
| status          | text        |                   |
| commissioned_at | timestamptz |                   |

### `batch` — 발효 배치 (핵심 엔티티)

| 컬럼                 | 타입        | 비고               |
| -------------------- | ----------- | ------------------ |
| id                   | text        | **PK**, **title**  |
| recipe_id            | text        | FK → `recipe.id`   |
| target_volume        | numeric     | 목표 생산량        |
| status               | text        | 예: `fermenting`   |
| planned_start        | timestamptz | 계획 시작 시점     |
| current_sugar_level  | numeric     | 현재 당도          |
| current_temperature  | numeric     | 현재 온도          |
| days_fermenting      | integer     | 발효 경과일        |
| assigned_tank_id     | text        | FK → `tank.id`     |
| assigned_operator_id | text        | FK → `operator.id` |
| last_operator_note   | text        |                    |

### `bottling_run` — 병입 작업

| 컬럼                 | 타입        | 비고               |
| -------------------- | ----------- | ------------------ |
| id                   | text        | **PK**, **title**  |
| batch_id             | text        | FK → `batch.id`    |
| line_id              | text        | FK → `line.id`     |
| planned_start        | timestamptz |                    |
| status               | text        |                    |
| assigned_operator_id | text        | FK → `operator.id` |

### `maintenance_log` — 유지보수 기록 (다형성)

| 컬럼         | 타입        | 비고                                             |
| ------------ | ----------- | ------------------------------------------------ |
| id           | text        | **PK**, **title**                                |
| target_type  | text        | 대상 종류 (예: `tank`, `line`)                   |
| target_id    | text        | 대상 인스턴스 ID. **다형성 참조 — FK 제약 없음** |
| type         | text        | 유지보수 유형                                    |
| status       | text        |                                                  |
| started_at   | timestamptz |                                                  |
| completed_at | timestamptz |                                                  |
| notes        | text        |                                                  |

> `target_type` + `target_id` 조합으로 여러 테이블을 가리키므로 DB 레벨 FK를 걸 수 없다. 무결성은 애플리케이션에서 보장.

### `operator` — 작업자

| 컬럼           | 타입   | 비고              |
| -------------- | ------ | ----------------- |
| id             | text   | **PK**, **title** |
| name           | text   |                   |
| certifications | text[] | 보유 자격 배열    |
| shift          | text   | 근무 조           |

### `recipe` — 레시피

| 컬럼                 | 타입    | 비고              |
| -------------------- | ------- | ----------------- |
| id                   | text    | **PK**, **title** |
| name                 | text    |                   |
| target_sugar_curve   | jsonb   | 목표 당도 곡선    |
| fermentation_days    | integer | 발효 기간         |
| required_ingredients | text[]  | 필요 재료 배열    |
| notes                | text    |                   |

### `quality_test` — 품질 검사

| 컬럼        | 타입        | 비고              |
| ----------- | ----------- | ----------------- |
| id          | text        | **PK**, **title** |
| batch_id    | text        | FK → `batch.id`   |
| test_date   | timestamptz |                   |
| ph          | numeric     |                   |
| sugar_level | numeric     |                   |
| notes       | text        |                   |
| tested_by   | text        | 검사자            |

---

## 메타데이터 테이블

모두 3-식별자(`id` UUID PK · `api_name` unique · `name` 표시용)를 기본으로 가진다. 아래 표는 **그 외 추가 컬럼**만 명시한다. (단, `audit_log`는 예외 — 아래 참고)

### `object_type` — 오브젝트 타입 정의

| 추가 컬럼        | 타입    | 비고                       |
| ---------------- | ------- | -------------------------- |
| description      | text    |                            |
| status           | text    |                            |
| visibility       | text    |                            |
| point_of_contact | text    |                            |
| edits_enabled    | boolean |                            |
| schema           | jsonb   |                            |
| datasource_table | text    | 대응하는 인스턴스 테이블명 |

### `property` — 속성(컬럼) 정의

| 추가 컬럼         | 타입    | 비고                                      |
| ----------------- | ------- | ----------------------------------------- |
| object_type_id    | uuid    | FK → `object_type.id`                     |
| data_type         | text    |                                           |
| required          | boolean |                                           |
| is_title          | boolean | 표시 대표 컬럼 여부                       |
| is_primary_key    | boolean | PK 여부                                   |
| datasource_column | text    | 인스턴스 테이블의 실제 컬럼명(snake_case) |

### `link` — 오브젝트 타입 간 관계 정의

| 추가 컬럼        | 타입 | 비고                                         |
| ---------------- | ---- | -------------------------------------------- |
| inverse_api_name | text | 역방향 api_name                              |
| inverse_name     | text | 역방향 표시명                                |
| source_type_id   | uuid | FK → `object_type.id`                        |
| target_type_id   | uuid | FK → `object_type.id`                        |
| via_property_id  | uuid | FK → `property.id` (관계를 매개하는 FK 컬럼) |
| cardinality      | text | 예: `many_to_one`                            |

### `action_type` — 액션 정의

| 추가 컬럼        | 타입  | 비고                  |
| ---------------- | ----- | --------------------- |
| object_type_id   | uuid  | FK → `object_type.id` |
| description      | text  |                       |
| parameter_schema | jsonb | JSON Schema 형식      |

### `audit_log` — 액션 실행 감사 로그

> **예외**: `api_name` / `name` 없음. `id`는 UUID PK.

| 컬럼                 | 타입        | 비고                                |
| -------------------- | ----------- | ----------------------------------- |
| id                   | uuid        | PK                                  |
| action_type_id       | uuid        | FK → `action_type.id`               |
| action_api_name      | text        | 스냅샷 (실행 시점의 값 고정)        |
| target_type_id       | uuid        | FK → `object_type.id`               |
| target_type_api_name | text        | 스냅샷                              |
| target_id            | text        | 대상 **인스턴스** ID (예: `B-2105`) |
| actor                | text        | 실행 주체                           |
| params               | jsonb       | 입력 파라미터                       |
| result               | jsonb       | 실행 결과                           |
| created_at           | timestamptz |                                     |

> **스냅샷 컬럼**(`action_api_name`, `target_type_api_name`)은 FK가 참조하는 원본이 나중에 바뀌거나 삭제돼도 로그가 당시 상태를 그대로 보존하도록 값을 복사해 둔다.

---

## 등록할 메타데이터 (populate)

여덟 개 인스턴스 테이블 전부에 대해:

- **`object_type`** 8행 — 각 인스턴스 테이블당 1행.
- **`property`** — 모든 컬럼당 1행. `api_name`은 camelCase, `datasource_column`은 snake_case. PK 컬럼은 `is_primary_key = true`, 대표 컬럼은 `is_title = true`로 표시.
- **`link`** — 아래 6개 관계. 각각 정방향/역방향 이름과 매개 property를 지정.

| 관계                | api_name / inverse                     | via                  | cardinality |
| ------------------- | -------------------------------------- | -------------------- | ----------- |
| Batch → Tank        | `assignedTank` / `assignedBatches`     | `assignedTankId`     | many_to_one |
| Batch → Operator    | `assignedOperator` / `assignedBatches` | `assignedOperatorId` | many_to_one |
| Batch → Recipe      | `recipe` / `batches`                   | `recipeId`           | many_to_one |
| BottlingRun → Batch | `batch` / `bottlingRuns`               | `batchId`            | many_to_one |
| BottlingRun → Line  | `line` / `bottlingRuns`                | `lineId`             | many_to_one |
| QualityTest → Batch | `batch` / `qualityTests`               | `batchId`            | many_to_one |

- **`action_type`** 1행:
  - `api_name`: `Batch.deferStart`
  - `description`: "Postpone the batch's planned start date"
  - `parameter_schema`: `newPlannedStart`(datetime 문자열)를 받는 JSON Schema

---

## 테스트 데이터 (라우트 검증용 최소 시드)

| 엔티티   | ID              | 비고                                                       |
| -------- | --------------- | ---------------------------------------------------------- |
| Tank     | `T-12`          |                                                            |
| Recipe   | `REC-LAGER-V3`  | 샘플 당도 곡선 포함                                        |
| Operator | `Park Kyungwon` |                                                            |
| Batch    | `B-2105`        | 위 셋(tank·recipe·operator) 모두 연결, status `fermenting` |
