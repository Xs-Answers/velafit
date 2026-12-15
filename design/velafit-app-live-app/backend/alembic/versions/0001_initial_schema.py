"""Initial enterprise schema for VelaFit (10 normalized tables with strict user isolation).

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-13
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JsonType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("nickname", sa.String(80), nullable=False),
        sa.Column("avatar_url", sa.Text(), nullable=True),
        sa.Column("is_guest", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "user_oauth_identities",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("identifier", sa.String(128), nullable=False),
        sa.Column("union_id", sa.String(128), nullable=True),
        sa.Column("credential_hash", sa.String(256), nullable=True),
        sa.Column("raw_profile", JsonType, nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("provider", "identifier", name="uq_oauth_provider_identifier"),
    )
    op.create_index("ix_user_oauth_identities_user_id", "user_oauth_identities", ["user_id"])
    op.create_index("ix_oauth_union_id", "user_oauth_identities", ["union_id"])

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False, unique=True),
        sa.Column("device_info", sa.String(160), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.create_index("ix_refresh_tokens_token_hash", "refresh_tokens", ["token_hash"], unique=True)
    op.create_index("ix_refresh_user_active", "refresh_tokens", ["user_id", "revoked_at"])

    op.create_table(
        "user_profiles",
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("gender", sa.String(16), nullable=False),
        sa.Column("age", sa.Integer(), nullable=False),
        sa.Column("height_cm", sa.Float(), nullable=False),
        sa.Column("initial_weight_kg", sa.Float(), nullable=False),
        sa.Column("current_weight_kg", sa.Float(), nullable=False),
        sa.Column("goal_weight_kg", sa.Float(), nullable=False),
        sa.Column("activity_level", sa.String(24), nullable=False),
        sa.Column("goal_type", sa.String(24), nullable=False),
        sa.Column("body_fat_pct", sa.Float(), nullable=True),
        sa.Column("waist_cm", sa.Float(), nullable=True),
        sa.Column("custom_kcal_limit", sa.Integer(), nullable=True),
        sa.Column("custom_macros", JsonType, nullable=True),
        sa.Column("preferences", JsonType, nullable=False),
        sa.Column("extra_state", JsonType, nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "meal_records",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("record_date", sa.String(16), nullable=False),
        sa.Column("meal_type", sa.String(16), nullable=False),
        sa.Column("meal_time", sa.String(16), nullable=False),
        sa.Column("dish_name", sa.String(200), nullable=True),
        sa.Column("photo_url", sa.Text(), nullable=True),
        sa.Column("gcs_uri", sa.Text(), nullable=True),
        sa.Column("tint_color", sa.String(64), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("plog_style", sa.String(32), nullable=False),
        sa.Column("plog_tags", JsonType, nullable=False),
        sa.Column("roast_json", JsonType, nullable=True),
        sa.Column("total_kcal", sa.Integer(), nullable=False),
        sa.Column("total_carb", sa.Float(), nullable=False),
        sa.Column("total_protein", sa.Float(), nullable=False),
        sa.Column("total_fat", sa.Float(), nullable=False),
        sa.Column("source", sa.String(24), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "record_date", "meal_type", name="uq_meal_user_date_type"),
    )
    op.create_index("ix_meal_user_date", "meal_records", ["user_id", "record_date"])

    op.create_table(
        "meal_items",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("meal_record_id", sa.Integer(), sa.ForeignKey("meal_records.id", ondelete="CASCADE"), nullable=False),
        sa.Column("client_item_id", sa.String(64), nullable=False),
        sa.Column("food_id", sa.String(64), nullable=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("en_name", sa.String(160), nullable=True),
        sa.Column("portion_g", sa.Float(), nullable=False),
        sa.Column("kcal", sa.Integer(), nullable=False),
        sa.Column("carb", sa.Float(), nullable=False),
        sa.Column("protein", sa.Float(), nullable=False),
        sa.Column("fat", sa.Float(), nullable=False),
        sa.Column("per100_json", JsonType, nullable=False),
        sa.Column("img", sa.Text(), nullable=False),
        sa.Column("matched", sa.Boolean(), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("anchor_json", JsonType, nullable=True),
    )
    op.create_index("ix_meal_items_meal_record_id", "meal_items", ["meal_record_id"])

    op.create_table(
        "daily_metrics",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("record_date", sa.String(16), nullable=False),
        sa.Column("steps", sa.Integer(), nullable=False),
        sa.Column("water_ml", sa.Integer(), nullable=False),
        sa.Column("sleep_min", sa.Integer(), nullable=False),
        sa.Column("weight_kg", sa.Float(), nullable=False),
        sa.Column("body_fat_pct", sa.Float(), nullable=True),
        sa.Column("waist_cm", sa.Float(), nullable=True),
        sa.Column("extra_burn_kcal", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "record_date", name="uq_metric_user_date"),
    )
    op.create_index("ix_metric_user_date", "daily_metrics", ["user_id", "record_date"])

    op.create_table(
        "workout_plans",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("mode", sa.String(24), nullable=False),
        sa.Column("default_rest_sec", sa.Integer(), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("week_number", sa.Integer(), nullable=False),
        sa.Column("total_weeks", sa.Integer(), nullable=False),
        sa.Column("completed_sessions", sa.Integer(), nullable=False),
        sa.Column("total_sessions", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("source", sa.String(24), nullable=False),
        sa.Column("days_json", JsonType, nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_plan_user_active", "workout_plans", ["user_id", "is_active"])

    op.create_table(
        "workout_logs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("record_date", sa.String(16), nullable=False),
        sa.Column("weekday_label", sa.String(16), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("duration_min", sa.Integer(), nullable=False),
        sa.Column("completed_sets", sa.Integer(), nullable=False),
        sa.Column("total_volume_kg", sa.Float(), nullable=False),
        sa.Column("kcal", sa.Integer(), nullable=False),
        sa.Column("distance_km", sa.Float(), nullable=True),
        sa.Column("avg_hr", sa.Integer(), nullable=True),
        sa.Column("intensity", sa.Integer(), nullable=False),
        sa.Column("extra_json", JsonType, nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_workout_user_date", "workout_logs", ["user_id", "record_date"])

    op.create_table(
        "agent_sessions",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_agent_session_user_updated", "agent_sessions", ["user_id", "updated_at"])

    op.create_table(
        "agent_messages",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("session_id", sa.String(64), sa.ForeignKey("agent_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("tool_calls_json", JsonType, nullable=False),
        sa.Column("actions_json", JsonType, nullable=False),
        sa.Column("provider", sa.String(32), nullable=True),
        sa.Column("model", sa.String(64), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_agent_msg_session", "agent_messages", ["session_id", "id"])
    op.create_index("ix_agent_messages_user_id", "agent_messages", ["user_id"])


def downgrade() -> None:
    op.drop_table("agent_messages")
    op.drop_table("agent_sessions")
    op.drop_table("workout_logs")
    op.drop_table("workout_plans")
    op.drop_table("daily_metrics")
    op.drop_table("meal_items")
    op.drop_table("meal_records")
    op.drop_table("user_profiles")
    op.drop_table("refresh_tokens")
    op.drop_table("user_oauth_identities")
    op.drop_table("users")
