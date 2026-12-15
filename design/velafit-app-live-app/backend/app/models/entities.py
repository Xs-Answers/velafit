from datetime import datetime
from typing import Any, Optional
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..core.database import Base
from ..core.security import utcnow

# PostgreSQL uses native JSONB; SQLite seamlessly falls back to JSON
JsonType = JSON().with_variant(JSONB(), "postgresql")


class User(Base):
    """主用户表（多端统一 UUID，严格隔离所有业务表）"""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    nickname: Mapped[str] = mapped_column(String(80), nullable=False, default="VelaFit 用户")
    avatar_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_guest: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    identities: Mapped[list["UserOAuthIdentity"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    profile: Mapped[Optional["UserProfile"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )


class UserOAuthIdentity(Base):
    """第三方/多方式登录凭据表（password / guest / wechat_app / wechat_h5 / wechat_mini）"""

    __tablename__ = "user_oauth_identities"
    __table_args__ = (
        UniqueConstraint("provider", "identifier", name="uq_oauth_provider_identifier"),
        Index("ix_oauth_union_id", "union_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    identifier: Mapped[str] = mapped_column(String(128), nullable=False)
    union_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    credential_hash: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    raw_profile: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)

    user: Mapped["User"] = relationship(back_populates="identities")


class RefreshToken(Base):
    """JWT 双 Token 轮换与吊销表"""

    __tablename__ = "refresh_tokens"
    __table_args__ = (Index("ix_refresh_user_active", "user_id", "revoked_at"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    device_info: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)


class UserProfile(Base):
    """用户身体档案、营养目标与 App 偏好"""

    __tablename__ = "user_profiles"

    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    gender: Mapped[str] = mapped_column(String(16), nullable=False, default="female")
    age: Mapped[int] = mapped_column(Integer, nullable=False, default=26)
    height_cm: Mapped[float] = mapped_column(Float, nullable=False, default=175.0)
    initial_weight_kg: Mapped[float] = mapped_column(Float, nullable=False, default=72.0)
    current_weight_kg: Mapped[float] = mapped_column(Float, nullable=False, default=68.4)
    goal_weight_kg: Mapped[float] = mapped_column(Float, nullable=False, default=65.0)
    activity_level: Mapped[str] = mapped_column(String(24), nullable=False, default="light")
    goal_type: Mapped[str] = mapped_column(String(24), nullable=False, default="lose")
    body_fat_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    waist_cm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    custom_kcal_limit: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    custom_macros: Mapped[Optional[dict[str, Any]]] = mapped_column(JsonType, nullable=True)
    preferences: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    extra_state: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    user: Mapped["User"] = relationship(back_populates="profile")


class MealRecord(Base):
    """每餐饮食主表（支持 Plog、AI 锐评、按日/餐次唯一聚合）"""

    __tablename__ = "meal_records"
    __table_args__ = (
        UniqueConstraint("user_id", "record_date", "meal_type", name="uq_meal_user_date_type"),
        Index("ix_meal_user_date", "user_id", "record_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    record_date: Mapped[str] = mapped_column(String(16), nullable=False)
    meal_type: Mapped[str] = mapped_column(String(16), nullable=False)
    meal_time: Mapped[str] = mapped_column(String(16), nullable=False, default="12:00")
    dish_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    photo_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    gcs_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tint_color: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    plog_style: Mapped[str] = mapped_column(String(32), nullable=False, default="nosh")
    plog_tags: Mapped[list[str]] = mapped_column(JsonType, nullable=False, default=list)
    roast_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JsonType, nullable=True)
    total_kcal: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_carb: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_protein: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_fat: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="manual")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    items: Mapped[list["MealItem"]] = relationship(
        back_populates="meal", cascade="all, delete-orphan", order_by="MealItem.id"
    )


class MealItem(Base):
    """规范化餐食食材明细表"""

    __tablename__ = "meal_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    meal_record_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("meal_records.id", ondelete="CASCADE"), index=True, nullable=False
    )
    client_item_id: Mapped[str] = mapped_column(String(64), nullable=False)
    food_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    en_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    portion_g: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    kcal: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    carb: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    protein: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fat: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    per100_json: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    img: Mapped[str] = mapped_column(Text, nullable=False, default="/assets/food-hero.png")
    matched: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    anchor_json: Mapped[Optional[list[int]]] = mapped_column(JsonType, nullable=True)

    meal: Mapped["MealRecord"] = relationship(back_populates="items")


class DailyMetric(Base):
    """每日身体与生活指标表（步数/饮水/睡眠/体重/体脂/腰围/额外消耗）"""

    __tablename__ = "daily_metrics"
    __table_args__ = (
        UniqueConstraint("user_id", "record_date", name="uq_metric_user_date"),
        Index("ix_metric_user_date", "user_id", "record_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    record_date: Mapped[str] = mapped_column(String(16), nullable=False)
    steps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    water_ml: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sleep_min: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False, default=65.0)
    body_fat_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    waist_cm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    extra_burn_kcal: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class WorkoutPlan(Base):
    """训练计划表（支持历史版本与当前激活计划）"""

    __tablename__ = "workout_plans"
    __table_args__ = (Index("ix_plan_user_active", "user_id", "is_active"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), nullable=False, default="fixed")
    default_rest_sec: Mapped[int] = mapped_column(Integer, nullable=False, default=90)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    week_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    total_weeks: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    completed_sessions: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_sessions: Mapped[int] = mapped_column(Integer, nullable=False, default=24)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="manual")
    days_json: Mapped[list[dict[str, Any]]] = mapped_column(JsonType, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class WorkoutLog(Base):
    """训练与运动打卡记录表"""

    __tablename__ = "workout_logs"
    __table_args__ = (Index("ix_workout_user_date", "user_id", "record_date"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    record_date: Mapped[str] = mapped_column(String(16), nullable=False)
    weekday_label: Mapped[str] = mapped_column(String(16), nullable=False, default="")
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    kind: Mapped[str] = mapped_column(String(24), nullable=False, default="cardio")
    duration_min: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    completed_sets: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    total_volume_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    kcal: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    distance_km: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    avg_hr: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    intensity: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    extra_json: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)


class AgentSession(Base):
    """VelaFit Coach Agent 多轮对话会话表"""

    __tablename__ = "agent_sessions"
    __table_args__ = (Index("ix_agent_session_user_updated", "user_id", "updated_at"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False, default="新对话")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    messages: Mapped[list["AgentMessage"]] = relationship(
        back_populates="session", cascade="all, delete-orphan", order_by="AgentMessage.id"
    )


class AgentMessage(Base):
    """VelaFit Coach Agent 消息与 Tool-Calling 审计表"""

    __tablename__ = "agent_messages"
    __table_args__ = (Index("ix_agent_msg_session", "session_id", "id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("agent_sessions.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls_json: Mapped[list[dict[str, Any]]] = mapped_column(JsonType, nullable=False, default=list)
    actions_json: Mapped[list[dict[str, Any]]] = mapped_column(JsonType, nullable=False, default=list)
    provider: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    model: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)

    session: Mapped["AgentSession"] = relationship(back_populates="messages")


class AgentTurn(Base):
    """幂等回执：同一用户同一 requestId 只执行、提交一次，重试直接回放。"""

    __tablename__ = "agent_turns"
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_agent_turn_user_request"),
        Index("ix_agent_turn_session", "session_id", "id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("agent_sessions.id", ondelete="CASCADE"), nullable=False
    )
    request_id: Mapped[str] = mapped_column(String(64), nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    response_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JsonType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class UserMemory(Base):
    """P0: 用户长期记忆表（伤病禁忌 / 饮食过敏 / 器械条件 / 偏好习惯，对标 WHOOP My Memory）"""

    __tablename__ = "user_memories"
    __table_args__ = (
        UniqueConstraint("user_id", "category", "memory_key", name="uq_user_memory_key"),
        Index("ix_user_memories_user_active", "user_id", "is_active"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    category: Mapped[str] = mapped_column(String(32), nullable=False)  # injury | allergy | equipment | preference | goal
    memory_key: Mapped[str] = mapped_column(String(96), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.9)
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="agent")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class UserGoalHistory(Base):
    """SparkyFitness-style versioned daily goals (one snapshot per effective date)."""

    __tablename__ = "user_goal_history"
    __table_args__ = (
        UniqueConstraint("user_id", "effective_date", name="uq_goal_history_user_date"),
        Index("ix_goal_history_user_date", "user_id", "effective_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    effective_date: Mapped[str] = mapped_column(String(16), nullable=False)  # YYYY-MM-DD
    kcal_limit: Mapped[int] = mapped_column(Integer, nullable=False)
    carb_g: Mapped[int] = mapped_column(Integer, nullable=False)
    protein_g: Mapped[int] = mapped_column(Integer, nullable=False)
    fat_g: Mapped[int] = mapped_column(Integer, nullable=False)
    steps_goal: Mapped[int] = mapped_column(Integer, nullable=False, default=8000)
    water_ml_goal: Mapped[int] = mapped_column(Integer, nullable=False, default=2000)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)


class ExternalDataProvider(Base):
    """SparkyFitness-style external health/data provider sync state per user."""

    __tablename__ = "external_data_providers"
    __table_args__ = (
        UniqueConstraint("user_id", "provider", name="uq_provider_user"),
        Index("ix_external_provider_user_enabled", "user_id", "is_enabled"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)  # health_connect | apple_health | garmin | ...
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    sync_cursor: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)
