"""Agent runtime v2: durable per-request idempotency receipts."

Revision ID: 0003_agent_turn_ledger
Revises: 0002_sparkyfitness_tables
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0003_agent_turn_ledger"
down_revision: Union[str, None] = "0002_sparkyfitness_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JsonType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "agent_turns",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("session_id", sa.String(64), sa.ForeignKey("agent_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("request_id", sa.String(64), nullable=False),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column("response_json", JsonType, nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("user_id", "request_id", name="uq_agent_turn_user_request"),
    )
    op.create_index("ix_agent_turn_session", "agent_turns", ["session_id", "id"])


def downgrade() -> None:
    op.drop_index("ix_agent_turn_session", table_name="agent_turns")
    op.drop_table("agent_turns")
