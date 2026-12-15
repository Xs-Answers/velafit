from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)
    nickname: Optional[str] = Field(default=None, max_length=64)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class GuestLoginRequest(BaseModel):
    deviceId: Optional[str] = Field(default=None, max_length=64)
    nickname: Optional[str] = Field(default="访客", max_length=64)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class RefreshTokenRequest(BaseModel):
    refreshToken: str = Field(min_length=10, max_length=256)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class LogoutRequest(BaseModel):
    refreshToken: Optional[str] = Field(default=None, max_length=256)
    revokeAll: bool = False


class WeChatLoginRequest(BaseModel):
    code: str = Field(min_length=1, max_length=256)
    state: Optional[str] = Field(default=None, max_length=128)
    scene: str = Field(default="app", pattern="^(app|web|mini|mock)$")
    mockNickname: Optional[str] = Field(default=None, max_length=64)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class EmailOtpSendRequest(BaseModel):
    email: str = Field(min_length=5, max_length=128)


class EmailOtpLoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=128)
    code: str = Field(min_length=4, max_length=8)
    nickname: Optional[str] = Field(default=None, max_length=64)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class SmsSendRequest(BaseModel):
    phone: str = Field(min_length=11, max_length=20)


class SmsLoginRequest(BaseModel):
    phone: str = Field(min_length=11, max_length=20)
    code: str = Field(min_length=4, max_length=8)
    nickname: Optional[str] = Field(default=None, max_length=64)
    deviceInfo: Optional[str] = Field(default=None, max_length=160)


class StateSyncPayload(BaseModel):
    userId: Optional[str] = Field(default=None)
    state: Dict[str, Any]


class PlogUpsertPayload(BaseModel):
    userId: str = Field(default="default")
    date: str
    mealType: str
    time: str = "12:00"
    dish: Optional[str] = None
    photoUrl: Optional[str] = None
    gcsUri: Optional[str] = None
    tintColor: Optional[str] = None
    note: Optional[str] = None
    plogStyle: Optional[str] = "nosh"
    plogTags: List[str] = Field(default_factory=list)
    items: List[Dict[str, Any]] = Field(default_factory=list)
    roast: Optional[Dict[str, Any]] = None


class RoastRequest(BaseModel):
    dish: str = ""
    mealType: str = "午餐"
    items: List[Dict[str, Any]] = Field(default_factory=list)
    totals: Dict[str, float] = Field(default_factory=dict)
    persona: str = "spicy"
    variant: int = 0
    userReply: Optional[str] = None


class RecognizeRequest(BaseModel):
    image: Optional[str] = None
    gcsUri: Optional[str] = None
    note: Optional[str] = ""
    meal: Optional[str] = "午餐"


class AgentChatRequest(BaseModel):
    prompt: Optional[str] = Field(default=None, max_length=2000)
    message: Optional[str] = Field(default=None, max_length=2000)
    image: Optional[str] = Field(default=None, max_length=8_000_000)
    sessionId: Optional[str] = Field(default=None, max_length=64)
    selectedDate: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    mode: str = Field(default="chat", max_length=32)
    context: Optional[Dict[str, Any]] = None
    requestId: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9_-]{8,64}$")
    # 同一 requestId 重复提交必须返回同一结果（幂等），用于 SSE 断线/客户端重试。


    @property
    def effective_message(self) -> str:
        return (self.message or self.prompt or "").strip()


class ApplyPlanRequest(BaseModel):
    plan: Dict[str, Any]


class GoalHistoryUpsertRequest(BaseModel):
    effectiveDate: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    kcalLimit: int = Field(ge=500, le=10000)
    carbG: int = Field(ge=0, le=1000)
    proteinG: int = Field(ge=0, le=500)
    fatG: int = Field(ge=0, le=500)
    stepsGoal: int = Field(default=8000, ge=0, le=100000)
    waterMlGoal: int = Field(default=2000, ge=0, le=10000)


class ExternalProviderUpsertRequest(BaseModel):
    isEnabled: bool = True
    syncCursor: Dict[str, Any] = Field(default_factory=dict)
    lastSyncedAt: Optional[datetime] = None
