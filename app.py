"""Local FastAPI preview for the static GitHub Pages frontend."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

import psycopg
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from psycopg.rows import dict_row
from scripts.lively_mascot_assets import MASCOT_DIST, patched_lively_mascot_bundle


ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
load_dotenv(ROOT / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
APP_SECRET = os.getenv("APP_SECRET", "")
SESSION_SECONDS = 8 * 60 * 60
VN_TIME = ZoneInfo("Asia/Ho_Chi_Minh")
TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{40,50}$")

app = FastAPI(title="Một lời xin lỗi", docs_url=None, redoc_url=None, openapi_url=None)


class LoginPayload(BaseModel):
    password: str


class ChoicePayload(BaseModel):
    choice: Literal["forgive", "think", "not_ready"]


def connect_db() -> psycopg.Connection:
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="Chưa cấu hình kết nối Neon.")
    try:
        return psycopg.connect(DATABASE_URL, row_factory=dict_row, connect_timeout=8)
    except psycopg.Error as exc:
        raise HTTPException(status_code=503, detail="Không kết nối được Neon.") from exc


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def sign_token(claims: dict[str, object]) -> str:
    payload = base64.urlsafe_b64encode(json.dumps(claims, separators=(",", ":")).encode()).rstrip(b"=").decode()
    signature = hmac.new(APP_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def read_token(token: str | None, token_type: str, subject: str | None = None) -> bool:
    if not token or not APP_SECRET:
        return False
    try:
        payload, signature = token.split(".", 1)
        expected = hmac.new(APP_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            return False
        raw = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))
        claims = json.loads(raw)
    except (ValueError, TypeError, json.JSONDecodeError):
        return False
    return (
        claims.get("type") == token_type
        and isinstance(claims.get("exp"), int)
        and claims["exp"] > int(time.time())
        and (subject is None or claims.get("sub") == subject)
    )


def bearer(request: Request) -> str | None:
    value = request.headers.get("authorization", "")
    return value[7:] if value.startswith("Bearer ") else None


def require_admin(request: Request) -> None:
    if not read_token(bearer(request), "admin", "admin"):
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập trang quản trị.")


def lookup_invite(token: str) -> str:
    if not TOKEN_PATTERN.fullmatch(token):
        raise HTTPException(status_code=404, detail="Liên kết không hợp lệ hoặc đã bị xóa.")
    try:
        with connect_db() as conn:
            row = conn.execute(
                "SELECT id FROM apology_invites WHERE token_hash = %s AND revoked_at IS NULL",
                (token_digest(token),),
            ).fetchone()
    except psycopg.Error as exc:
        raise HTTPException(status_code=503, detail="Chưa thể kiểm tra liên kết với Neon.") from exc
    if not row:
        raise HTTPException(status_code=404, detail="Liên kết không hợp lệ hoặc đã bị xóa.")
    return row["id"]


@app.middleware("http")
async def privacy_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; media-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    if request.url.path in {"/admin", "/admin.html"} or request.url.path.startswith(("/api/", "/i/")):
        response.headers["Cache-Control"] = "no-store"
    if request.url.path in {"/admin", "/admin.html"} or request.url.path.startswith("/i/"):
        response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    return response


@app.get("/", response_class=HTMLResponse)
def home() -> FileResponse:
    return FileResponse(STATIC / "index.html")


@app.get("/admin", response_class=HTMLResponse)
@app.get("/admin.html", response_class=HTMLResponse)
def admin_page() -> FileResponse:
    return FileResponse(STATIC / "admin.html")


@app.get("/i/{token}")
def invite_page(token: str) -> RedirectResponse:
    lookup_invite(token)
    return RedirectResponse(f"/index.html#t={token}")


@app.get("/media/hero.jpg")
def hero_image() -> FileResponse:
    return FileResponse(ROOT / "sddefault.jpg", media_type="image/jpeg")


@app.get("/media/music.m4a")
def background_music() -> FileResponse:
    return FileResponse(ROOT / "nhạc nền.m4a", media_type="audio/mp4")


@app.get("/vendor/lively-mascot/lively-mascot.min.js")
def lively_mascot_script() -> Response:
    return Response(patched_lively_mascot_bundle(), media_type="text/javascript")


@app.get("/api/health")
def health() -> dict[str, str]:
    with connect_db() as conn:
        conn.execute("SELECT 1")
    return {"status": "ok", "database": "connected"}


@app.post("/api/invite/{token}/open")
def record_open(token: str) -> dict[str, object]:
    invite_id = lookup_invite(token)
    with connect_db() as conn:
        conn.execute(
            "INSERT INTO apology_events (invite_id, event_type) VALUES (%s, 'opened')",
            (invite_id,),
        )
    consent_token = sign_token({
        "sub": invite_id,
        "type": "consent",
        "exp": int(time.time()) + SESSION_SECONDS,
    })
    return {"saved": True, "consent_token": consent_token}


@app.post("/api/invite/{token}/response")
def record_response(token: str, payload: ChoicePayload, request: Request) -> dict[str, bool]:
    invite_id = lookup_invite(token)
    if not read_token(bearer(request), "consent", invite_id):
        raise HTTPException(status_code=403, detail="Cần cho phép ghi nhận trước khi lưu lựa chọn.")
    with connect_db() as conn:
        conn.execute(
            "INSERT INTO apology_events (invite_id, event_type, response) VALUES (%s, 'response', %s)",
            (invite_id, payload.choice),
        )
    return {"saved": True}


@app.post("/api/admin/login")
def login(payload: LoginPayload) -> dict[str, object]:
    if not ADMIN_PASSWORD or not APP_SECRET:
        raise HTTPException(status_code=503, detail="Thiếu ADMIN_PASSWORD hoặc APP_SECRET trong .env.")
    expected = hashlib.sha256(ADMIN_PASSWORD.encode()).digest()
    received = hashlib.sha256(payload.password.encode()).digest()
    if not hmac.compare_digest(received, expected):
        raise HTTPException(status_code=401, detail="Mật khẩu chưa đúng.")
    token = sign_token({
        "sub": "admin",
        "type": "admin",
        "exp": int(time.time()) + SESSION_SECONDS,
    })
    return {"access_token": token, "token_type": "Bearer", "expires_in": SESSION_SECONDS}


@app.post("/api/admin/invites")
def create_invite(request: Request) -> dict[str, str]:
    require_admin(request)
    token = secrets.token_urlsafe(32)
    invite_id = uuid.uuid4().hex
    with connect_db() as conn:
        conn.execute(
            "INSERT INTO apology_invites (id, token_hash) VALUES (%s, %s)",
            (invite_id, token_digest(token)),
        )
    return {"id": invite_id, "token": token}


@app.get("/api/admin/data")
def admin_data(request: Request) -> dict[str, object]:
    require_admin(request)
    with connect_db() as conn:
        invites = conn.execute(
            """
            SELECT i.id, i.label, i.created_at, i.revoked_at,
                   COUNT(e.id) FILTER (WHERE e.event_type = 'opened')::int AS open_count,
                   MAX(e.created_at) FILTER (WHERE e.event_type = 'opened') AS last_opened_at,
                   COUNT(e.id) FILTER (WHERE e.response = 'forgive')::int AS forgive_count,
                   COUNT(e.id) FILTER (WHERE e.response = 'think')::int AS think_count,
                   COUNT(e.id) FILTER (WHERE e.response = 'not_ready')::int AS not_ready_count
            FROM apology_invites AS i
            LEFT JOIN apology_events AS e ON e.invite_id = i.id
            GROUP BY i.id
            ORDER BY i.created_at DESC
            """
        ).fetchall()
        events = conn.execute(
            """
            SELECT e.id, e.invite_id, i.label, e.event_type, e.response, e.created_at
            FROM apology_events AS e
            JOIN apology_invites AS i ON i.id = e.invite_id
            ORDER BY e.created_at DESC
            LIMIT 100
            """
        ).fetchall()

    def localize(row: dict[str, object]) -> dict[str, object]:
        result = dict(row)
        for key, value in result.items():
            if hasattr(value, "astimezone"):
                result[key] = value.astimezone(VN_TIME).isoformat()
        return result

    return {"invites": [localize(row) for row in invites], "events": [localize(row) for row in events]}


@app.delete("/api/admin/data")
def reset_data(request: Request) -> dict[str, bool]:
    require_admin(request)
    with connect_db() as conn:
        conn.execute("DELETE FROM apology_invites")
    return {"deleted": True}


app.mount(
    "/vendor/lively-mascot",
    StaticFiles(directory=MASCOT_DIST, check_dir=False),
    name="lively-mascot",
)
app.mount("/", StaticFiles(directory=STATIC), name="site")
