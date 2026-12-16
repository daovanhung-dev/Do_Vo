import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { attachDatabasePool } from "@neon/functions";
import { Hono } from "hono";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
const adminPassword = process.env.ADMIN_PASSWORD;
const appSecret = process.env.APP_SECRET;
const rawOrigins = process.env.APP_ORIGINS;

if (!databaseUrl || !adminPassword || !appSecret || !rawOrigins) {
  throw new Error("DATABASE_URL, ADMIN_PASSWORD, APP_SECRET, and APP_ORIGINS are required");
}

const allowedOrigins = new Set(
  rawOrigins.split(",").map((value) => value.trim()).filter(Boolean),
);
if (allowedOrigins.size === 0) throw new Error("APP_ORIGINS must contain an allowed browser origin");

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
attachDatabasePool(pool);

type TokenClaims = { sub: string; type: "admin" | "consent"; exp: number };
const tokenLifetimeSeconds = 8 * 60 * 60;
const inviteTokenPattern = /^[A-Za-z0-9_-]{40,50}$/;
const choices = new Set(["forgive", "think", "not_ready"]);

function digestToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function signToken(claims: TokenClaims): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", appSecret).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

function readToken(value: string | undefined, type: TokenClaims["type"], subject?: string): TokenClaims | null {
  if (!value) return null;
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = createHmac("sha256", appSecret).update(payload).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, "hex");
  } catch {
    return null;
  }
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TokenClaims;
    if (claims.type !== type || !Number.isInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    if (subject && claims.sub !== subject) return null;
    return claims;
  } catch {
    return null;
  }
}

function bearer(request: Request): string | undefined {
  const value = request.headers.get("authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7) : undefined;
}

function constantTimePasswordMatch(candidate: string): boolean {
  const expected = createHash("sha256").update(adminPassword, "utf8").digest();
  const received = createHash("sha256").update(candidate, "utf8").digest();
  return timingSafeEqual(received, expected);
}

async function inviteId(token: string): Promise<string | null> {
  if (!inviteTokenPattern.test(token)) return null;
  const result = await pool.query<{ id: string }>(
    "SELECT id FROM apology_invites WHERE token_hash = $1 AND revoked_at IS NULL",
    [digestToken(token)],
  );
  return result.rows[0]?.id ?? null;
}

async function jsonBody<T>(request: Request): Promise<T | null> {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 4096) return null;
  try {
    return await request.json() as T;
  } catch {
    return null;
  }
}

const app = new Hono();

app.get("/api/health", async (c) => {
  await pool.query("SELECT 1");
  return c.json({ status: "ok", database: "connected" });
});

app.post("/api/invite/:token/open", async (c) => {
  const id = await inviteId(c.req.param("token"));
  if (!id) return c.json({ detail: "Liên kết không hợp lệ hoặc đã bị xóa." }, 404);
  await pool.query("INSERT INTO apology_events (invite_id, event_type) VALUES ($1, 'opened')", [id]);
  const consentToken = signToken({
    sub: id,
    type: "consent",
    exp: Math.floor(Date.now() / 1000) + tokenLifetimeSeconds,
  });
  return c.json({ saved: true, consent_token: consentToken });
});

app.post("/api/invite/:token/response", async (c) => {
  const id = await inviteId(c.req.param("token"));
  if (!id) return c.json({ detail: "Liên kết không hợp lệ hoặc đã bị xóa." }, 404);
  if (!readToken(bearer(c.req.raw), "consent", id)) {
    return c.json({ detail: "Cần cho phép ghi nhận trước khi lưu lựa chọn." }, 403);
  }
  const body = await jsonBody<{ choice?: string }>(c.req.raw);
  if (!body?.choice || !choices.has(body.choice)) return c.json({ detail: "Lựa chọn không hợp lệ." }, 400);
  await pool.query(
    "INSERT INTO apology_events (invite_id, event_type, response) VALUES ($1, 'response', $2)",
    [id, body.choice],
  );
  return c.json({ saved: true });
});

app.post("/api/admin/login", async (c) => {
  const body = await jsonBody<{ password?: string }>(c.req.raw);
  if (!body?.password || !constantTimePasswordMatch(body.password)) {
    return c.json({ detail: "Mật khẩu chưa đúng." }, 401);
  }
  const accessToken = signToken({
    sub: "admin",
    type: "admin",
    exp: Math.floor(Date.now() / 1000) + tokenLifetimeSeconds,
  });
  return c.json({ access_token: accessToken, token_type: "Bearer", expires_in: tokenLifetimeSeconds });
});

app.post("/api/admin/invites", async (c) => {
  if (!readToken(bearer(c.req.raw), "admin", "admin")) {
    return c.json({ detail: "Vui lòng đăng nhập trang quản trị." }, 401);
  }
  const token = randomBytes(32).toString("base64url");
  const id = randomUUID();
  await pool.query("INSERT INTO apology_invites (id, token_hash) VALUES ($1, $2)", [id, digestToken(token)]);
  return c.json({ id, token });
});

app.get("/api/admin/data", async (c) => {
  if (!readToken(bearer(c.req.raw), "admin", "admin")) {
    return c.json({ detail: "Vui lòng đăng nhập trang quản trị." }, 401);
  }
  const invites = await pool.query(
    `SELECT i.id, i.label, i.created_at, i.revoked_at,
            COUNT(e.id) FILTER (WHERE e.event_type = 'opened')::int AS open_count,
            MAX(e.created_at) FILTER (WHERE e.event_type = 'opened') AS last_opened_at,
            COUNT(e.id) FILTER (WHERE e.response = 'forgive')::int AS forgive_count,
            COUNT(e.id) FILTER (WHERE e.response = 'think')::int AS think_count,
            COUNT(e.id) FILTER (WHERE e.response = 'not_ready')::int AS not_ready_count
     FROM apology_invites AS i
     LEFT JOIN apology_events AS e ON e.invite_id = i.id
     GROUP BY i.id
     ORDER BY i.created_at DESC`,
  );
  const events = await pool.query(
    `SELECT e.id, e.invite_id, i.label, e.event_type, e.response, e.created_at
     FROM apology_events AS e
     JOIN apology_invites AS i ON i.id = e.invite_id
     ORDER BY e.created_at DESC
     LIMIT 100`,
  );
  return c.json({ invites: invites.rows, events: events.rows });
});

app.delete("/api/admin/data", async (c) => {
  if (!readToken(bearer(c.req.raw), "admin", "admin")) {
    return c.json({ detail: "Vui lòng đăng nhập trang quản trị." }, 401);
  }
  await pool.query("DELETE FROM apology_invites");
  return c.json({ deleted: true });
});

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Max-Age": "600",
  "Vary": "Origin",
});

const handler = {
  async fetch(request: Request): Promise<Response> {
    const origin = request.headers.get("origin") || "";
    if (!allowedOrigins.has(origin)) {
      return Response.json({ detail: "Origin không được phép." }, { status: 403 });
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const response = await app.fetch(request);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(corsHeaders(origin))) headers.set(key, value);
    headers.set("Cache-Control", "no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};

export default handler;
