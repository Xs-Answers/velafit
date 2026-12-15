"""SparkyFitness-derived tables: versioned goal history and external provider sync state.

Revision ID: 0002_sparkyfitness_tables
Revises: 0001_initial_schema
Create Date: 2026-12-14
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_sparkyfitness_tables"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JsonType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "user_goal_history",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("effective_date", sa.String(16), nullable=False),
        sa.Column("kcal_limit", sa.Integer(), nullable=False),
        sa.Column("carb_g", sa.Integer(), nullable=False),
        sa.Column("protein_g", sa.Integer(), nullable=False),
        sa.Column("fat_g", sa.Integer(), nullable=False),
        sa.Column("steps_goal", sa.Integer(), nullable=False),
        sa.Column("water_ml_goal", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "effective_date", name="uq_goal_history_user_date"),
    )
    op.create_index("ix_goal_history_user_date", "user_goal_history", ["user_id", "effective_date"])

    op.create_table(
        "external_data_providers",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), nullable=False),
        sa.Column("last_synced_at", sa.DateTime(), nullable=True),
        sa.Column("sync_cursor", JsonType, nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "provider", name="uq_provider_user"),
    )
    op.create_index(
        "ix_external_provider_user_enabled", "external_data_providers", ["user_id", "is_enabled"]
    )


def downgrade() -> None:
    op.drop_index("ix_external_provider_user_enabled", table_name="external_data_providers")
    op.drop_table("external_data_providers")
    op.drop_index("ix_goal_history_user_date", table_name="user_goal_history")
    op.drop_table("user_goal_history")
