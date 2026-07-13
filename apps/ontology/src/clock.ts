// 강의 서사용 고정 시계.
//
// 프로세스의 "현재 시각"을 COURSE_NOW 에 고정하고, 그 시점부터 실제 경과 시간만큼
// 정상적으로 흐르게 한다. Date.now() 와 인자 없는 new Date() 는 고정된 시각을,
// new Date(value) 는 평소대로 파싱한다.
//
// 라우트 핸들러가 실행되기 전에 활성화되어야 하므로 서버 엔트리(index.ts)에서
// 가장 먼저 import 한다.

const OriginalDate = globalThis.Date;

function computeOffset(): number {
  const raw = process.env.COURSE_NOW;
  if (!raw) return 0;
  const anchor = OriginalDate.parse(raw);
  if (Number.isNaN(anchor)) {
    console.warn(`COURSE_NOW is not a valid date: "${raw}" — using real time.`);
    return 0;
  }
  // 부팅 시점의 실제 시각과 고정 시각의 차이. 이후 Date.now() 는 실제 경과분을
  // 더해 흘러간다.
  return anchor - OriginalDate.now();
}

const offset = computeOffset();

class AnchoredDate extends OriginalDate {
  constructor(...args: any[]) {
    if (args.length === 0) {
      // 인자 없는 new Date() → 고정 시각(+경과).
      super(OriginalDate.now() + offset);
    } else {
      // new Date(value) / new Date(y, m, ...) → 원래 동작대로 파싱.
      super(...(args as ConstructorParameters<typeof OriginalDate>));
    }
  }

  static override now(): number {
    return OriginalDate.now() + offset;
  }
}

globalThis.Date = AnchoredDate as DateConstructor;

export {};
