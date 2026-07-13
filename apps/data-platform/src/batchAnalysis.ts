// 배치 sugar level vs 목표 곡선 분석 + 최근 탱크 유지보수 판정.

const GREEN_MAX = 0.005;
const AMBER_MAX = 0.008;
const BEHIND_MIN = 0.008; // 목표보다 이만큼 이상 높으면(=발효 지연) "behind".
const EPS = 1e-6;
const MAINTENANCE_WINDOW_DAYS = 7;

export type SugarBand = "green" | "amber" | "red" | "none";

export interface AnalyzedBatch {
  id: string;
  recipeId: string | null;
  recipeName: string | null;
  status: string | null;
  daysFermenting: number | null;
  tankId: string | null;
  tankName: string | null;
  current: number | null;
  target: number | null;
  deviation: number | null; // current - target (양수 = 목표보다 높음 = 뒤처짐)
  band: SugarBand;
  behind: boolean;
  recentTankMaintenance: boolean;
}

type Row = Record<string, unknown>;

interface CurvePoint {
  day: number;
  value: number;
}

// {"day_1":1.05,"day_8":1.012,...} → [{day,value}] (day 오름차순).
export function parseCurve(curve: unknown): CurvePoint[] {
  if (!curve || typeof curve !== "object") return [];
  return Object.entries(curve as Record<string, unknown>)
    .map(([k, v]) => ({ day: Number(k.replace(/^day_/, "")), value: Number(v) }))
    .filter((p) => Number.isFinite(p.day) && Number.isFinite(p.value))
    .sort((a, b) => a.day - b.day);
}

// 해당 발효일의 목표값. 정의된 두 지점 사이는 선형 보간, 양끝은 클램프.
export function targetAtDay(points: CurvePoint[], day: number): number | null {
  if (points.length === 0) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (day <= first.day) return first.value;
  if (day >= last.day) return last.value;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (day >= a.day && day <= b.day) {
      const t = (day - a.day) / (b.day - a.day);
      return a.value + t * (b.value - a.value);
    }
  }
  return last.value;
}

export function sugarBand(deviation: number | null): SugarBand {
  if (deviation === null) return "none";
  const abs = Math.abs(deviation);
  if (abs <= GREEN_MAX + EPS) return "green";
  if (abs <= AMBER_MAX + EPS) return "amber";
  return "red";
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function str(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

// COURSE_NOW 기준 최근 7일 내 유지보수가 있는 탱크 id 집합.
function recentlyMaintainedTanks(maints: Row[], nowMs: number): Set<string> {
  const windowStart = nowMs - MAINTENANCE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const tanks = new Set<string>();
  for (const m of maints) {
    if (m.targetType !== "tank") continue;
    const tankId = str(m.targetId);
    if (!tankId) continue;
    const dateRaw = m.completedAt ?? m.startedAt;
    if (dateRaw === null || dateRaw === undefined) continue;
    const t = new Date(String(dateRaw)).getTime();
    if (Number.isNaN(t)) continue;
    if (t >= windowStart && t <= nowMs) tanks.add(tankId);
  }
  return tanks;
}

export function analyzeBatches(
  batches: Row[],
  recipes: Row[],
  tanks: Row[],
  maints: Row[],
  nowMs: number,
): AnalyzedBatch[] {
  const recipesById = new Map(recipes.map((r) => [String(r.id), r]));
  const tanksById = new Map(tanks.map((t) => [String(t.id), t]));
  const recentTanks = recentlyMaintainedTanks(maints, nowMs);

  return batches.map((b) => {
    const recipeId = str(b.recipeId);
    const recipe = recipeId ? recipesById.get(recipeId) : undefined;
    const tankId = str(b.assignedTankId);
    const tank = tankId ? tanksById.get(tankId) : undefined;

    const current = num(b.currentSugarLevel);
    const days = num(b.daysFermenting);
    const points = recipe ? parseCurve(recipe.targetSugarCurve) : [];
    const target = days !== null ? targetAtDay(points, days) : null;

    const deviation =
      current !== null && target !== null ? current - target : null;

    return {
      id: String(b.id),
      recipeId,
      recipeName: recipe ? str(recipe.name) : null,
      status: str(b.status),
      daysFermenting: days,
      tankId,
      tankName: tank ? str(tank.name) : null,
      current,
      target,
      deviation,
      band: sugarBand(deviation),
      behind: deviation !== null && deviation >= BEHIND_MIN - EPS,
      recentTankMaintenance: tankId ? recentTanks.has(tankId) : false,
    };
  });
}

// 프런트에 주입된 COURSE_NOW 기준 시각(ms). 없으면 실제 시각으로 폴백.
export function courseNowMs(): number {
  const parsed = Date.parse(__COURSE_NOW__);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}
