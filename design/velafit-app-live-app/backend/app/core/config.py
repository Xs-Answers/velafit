from functools import lru_cache
from pathlib import Path
from secrets import token_urlsafe

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DEFAULT_SQLITE_URL = f"sqlite+aiosqlite:///{(BACKEND_DIR / 'velafit_v2.db').as_posix()}"


def _normalize_async_db_url(raw: str) -> str:
    url = raw.strip()
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+asyncpg://", 1)
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+asyncpg://", 1)
    if url.startswith("postgresql+psycopg2://"):
        return url.replace("postgresql+psycopg2://", "postgresql+asyncpg://", 1)
    if url.startswith("sqlite:///") and not url.startswith("sqlite+aiosqlite:///"):
        return url.replace("sqlite:///", "sqlite+aiosqlite:///", 1)
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(BACKEND_DIR / ".env"), str(PROJECT_ROOT / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "VelaFit Enterprise API & Coach Agent"
    app_version: str = "2.0.0"
    env: str = "development"
    host: str = "0.0.0.0"
    port: int = 8787
    cors_origins: str = "*"

    # Database (PostgreSQL 16 in GCloud prod, SQLite async in local dev)
    database_url: str = DEFAULT_SQLITE_URL
    db_echo: bool = False
    db_pool_size: int = 10
    db_max_overflow: int = 20

    # Redis (optional: falls back to in-memory TTL store when empty)
    redis_url: str = ""

    # Dual-token JWT Auth
    # No hardcoded fallback secret: an unset JWT_SECRET generates a random
    # per-process value (tokens invalidate on restart). Production MUST set
    # JWT_SECRET via environment/Secret Manager so sessions survive restarts.
    jwt_secret: str = Field(default_factory=lambda: token_urlsafe(48))
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 120
    refresh_token_expire_days: int = 30
    require_auth: bool = False

    # WeChat OAuth2 (App / Web / MiniProgram)
    wechat_app_id: str = ""
    wechat_app_secret: str = ""
    wechat_web_app_id: str = ""
    wechat_web_app_secret: str = ""
    wechat_mini_app_id: str = ""
    wechat_mini_app_secret: str = ""
    wechat_redirect_uri: str = ""
    wechat_mock_enabled: bool = True

    # Email OTP Passwordless Login (Resend / SMTP / Sandbox Mock)
    email_mock_enabled: bool = True
    resend_api_key: str = ""
    email_from: str = "VelaFit <onboarding@resend.dev>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""

    # Phone SMS Verification Login (Aliyun SMS / Webhook / Sandbox Mock)
    sms_provider: str = "mock"
    sms_mock_enabled: bool = True
    sms_webhook_url: str = ""
    aliyun_sms_access_key_id: str = ""
    aliyun_sms_access_key_secret: str = ""
    aliyun_sms_sign_name: str = ""
    aliyun_sms_template_code: str = ""

    # LLM Providers (DeepSeek Function Calling Strict/Reasoner + Qwen DashScope + Gemini)
    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com/beta"
    deepseek_model: str = "deepseek-chat"
    deepseek_strict_tools: bool = True

    openai_api_key: str = ""
    openai_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    openai_model: str = "qwen-plus"
    openai_vision_model: str = "qwen3-vl-plus"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    # Legacy env aliases
    ai_api_key: str = ""
    ai_base_url: str = ""
    ai_model: str = ""
    ai_agent_model: str = ""

    # Optional Dashboard Admin Token (leave empty for open demo access)
    dashboard_token: str = ""

    @property
    def async_database_url(self) -> str:
        return _normalize_async_db_url(self.database_url or DEFAULT_SQLITE_URL)

    @property
    def effective_openai_key(self) -> str:
        return (self.openai_api_key or self.ai_api_key).strip()

    @property
    def effective_openai_base_url(self) -> str:
        return (self.ai_base_url or self.openai_base_url).strip().rstrip("/")

    @property
    def effective_chat_model(self) -> str:
        return (self.ai_agent_model or self.openai_model or self.ai_model or "qwen-plus").strip()

    @property
    def effective_vision_model(self) -> str:
        return (self.openai_vision_model or "qwen3-vl-plus").strip()

    @property
    def is_deepseek_active(self) -> bool:
        return bool(self.deepseek_api_key.strip()) or ("deepseek" in self.effective_openai_base_url.lower())

    @property
    def effective_agent_key(self) -> str:
        return (self.deepseek_api_key.strip() or self.effective_openai_key).strip()

    @property
    def effective_agent_base_url(self) -> str:
        if self.deepseek_api_key.strip():
            return self.deepseek_base_url.strip().rstrip("/")
        return self.effective_openai_base_url

    @property
    def effective_agent_model(self) -> str:
        if self.deepseek_api_key.strip():
            return (self.deepseek_model or "deepseek-chat").strip()
        return self.effective_chat_model

    @property
    def use_deepseek_strict_tools(self) -> bool:
        return (
            self.is_deepseek_active
            and self.deepseek_strict_tools
            and "/beta" in self.effective_agent_base_url.lower()
        )

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
