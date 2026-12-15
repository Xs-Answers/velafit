from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String, Text, UniqueConstraint
from .database import Base


class UserAccountRecord(Base):
    """轻量 JWT 用户账号表（支持账号密码与匿名游客一键登录）"""

    __tablename__ = "user_accounts"

    id = Column(String(64), primary_key=True, index=True)
    username = Column(String(80), unique=True, index=True, nullable=False)
    nickname = Column(String(80), nullable=False, default="VelaFit 用户")
    password_hash = Column(String(256), nullable=False)
    is_guest = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class UserStateRecord(Base):
    """存储用户完整档案、训练计划、设置及完整状态快照"""

    __tablename__ = "user_states"

    user_id = Column(String(64), primary_key=True, index=True)
    profile_json = Column(Text, nullable=False, default="{}")
    plan_json = Column(Text, nullable=False, default="{}")
    extra_state_json = Column(Text, nullable=False, default="{}")
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class MealPlogRecord(Base):
    """食物 Plog 与每餐饮食记录表（含食材明细、画风、贴纸与 AI 锐评）"""

    __tablename__ = "meal_plogs"
    __table_args__ = (UniqueConstraint("user_id", "date", "meal_type", name="uq_user_date_meal"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(64), index=True, nullable=False, default="default")
    date = Column(String(16), index=True, nullable=False)
    meal_type = Column(String(16), nullable=False)
    time = Column(String(16), nullable=False, default="12:00")
    dish = Column(String(200), nullable=True)
    photo_url = Column(Text, nullable=True)
    gcs_uri = Column(Text, nullable=True)
    tint_color = Column(String(64), nullable=True)
    note = Column(Text, nullable=True)
    plog_style = Column(String(32), nullable=True, default="nosh")
    plog_tags_json = Column(Text, nullable=False, default="[]")
    items_json = Column(Text, nullable=False, default="[]")
    roast_json = Column(Text, nullable=True)
    total_kcal = Column(Integer, nullable=False, default=0)
    total_carb = Column(Float, nullable=False, default=0.0)
    total_protein = Column(Float, nullable=False, default=0.0)
    total_fat = Column(Float, nullable=False, default=0.0)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class DailyMetricRecord(Base):
    """每日饮水、步数、睡眠、体重与额外消耗表"""

    __tablename__ = "daily_metrics"
    __table_args__ = (UniqueConstraint("user_id", "date", name="uq_user_metric_date"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(64), index=True, nullable=False, default="default")
    date = Column(String(16), index=True, nullable=False)
    steps = Column(Integer, nullable=False, default=0)
    water_ml = Column(Integer, nullable=False, default=0)
    sleep_min = Column(Integer, nullable=False, default=0)
    weight_kg = Column(Float, nullable=False, default=65.0)
    extra_burn_kcal = Column(Integer, nullable=False, default=0)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class WorkoutLogRecord(Base):
    """训练打卡日志表"""

    __tablename__ = "workout_logs"

    id = Column(String(64), primary_key=True)
    user_id = Column(String(64), index=True, nullable=False, default="default")
    date = Column(String(16), index=True, nullable=False)
    payload_json = Column(Text, nullable=False, default="{}")
    kcal = Column(Integer, nullable=False, default=0)
    duration_min = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
