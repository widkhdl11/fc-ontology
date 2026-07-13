// 가장 먼저 로드 — COURSE_NOW 로 전역 Date 를 고정한 뒤 나머지가 실행되게 한다.
import "./clock.ts";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { sql } from "kysely";
import { db } from "./db.ts";
import { actionRoutes } from "./routes/actions.ts";
import { metaRoutes } from "./routes/meta.ts";
import { objectRoutes } from "./routes/objects.ts";

const app = new Hono();

app.get("/health", async (c) => {
  try {
    await sql`select 1`.execute(db);
    return c.json({ status: "ok", db: "up" });
  } catch (error) {
    return c.json(
      { status: "error", db: "down", message: (error as Error).message },
      503,
    );
  }
});

// 정적 경로 /meta/* 가 동적 /:type 에 가려지지 않도록 meta 라우트를 먼저 마운트한다.
app.route("/api/objects", metaRoutes);
app.route("/api/objects", actionRoutes);
app.route("/api/objects", objectRoutes);

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`fc-ontology listening on http://localhost:${info.port}`);
});
