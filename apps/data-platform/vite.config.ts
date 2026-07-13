import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 저장소 루트 .env 의 COURSE_NOW 를 읽어 프런트엔드에 주입한다.
function readCourseNow(): string {
  try {
    const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
    const text = readFileSync(envPath, "utf8");
    const match = text.match(/^COURSE_NOW=(.*)$/m);
    return (match?.[1] ?? "").trim();
  } catch {
    return "";
  }
}

export default defineConfig({
  plugins: [react()],
  define: {
    // 빌드 시 상수로 치환되어 프런트 코드에서 __COURSE_NOW__ 로 접근.
    __COURSE_NOW__: JSON.stringify(readCourseNow()),
  },
  server: {
    // ontology API(:3000)로 프록시해 CORS 없이 /api 를 상대경로로 호출한다.
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
