from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator


class EmployeeOut(BaseModel):
    id: int
    name: str


class EmployeeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        return value.strip()


class MeetingCreate(BaseModel):
    title: str = Field(default="", max_length=200)
    starts_at: datetime
    ends_at: datetime
    participant_ids: list[int] = Field(min_length=1)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def validate_time_range(self):
        if self.ends_at <= self.starts_at:
            raise ValueError("Время окончания должно быть позже начала")
        return self


class ParticipantOut(BaseModel):
    id: int
    name: str


class MeetingOut(BaseModel):
    id: int
    title: str
    starts_at: datetime
    ends_at: datetime
    participants: list[ParticipantOut]
