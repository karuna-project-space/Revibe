from datetime import time
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class VendorHoursDayIn(BaseModel):
    day_of_week: Annotated[int, Field(ge=0, le=6)]
    is_closed: bool = False
    open_time: time | None = None
    close_time: time | None = None

    @model_validator(mode="after")
    def _times_make_sense(self) -> "VendorHoursDayIn":
        if self.is_closed:
            return self
        if self.open_time is None or self.close_time is None:
            raise ValueError("open_time and close_time are required unless is_closed=True")
        if self.close_time <= self.open_time:
            raise ValueError("close_time must be after open_time")
        return self


class VendorHoursUpdateIn(BaseModel):
    """Full-week replacement. Must include 7 unique day_of_week values 0..6."""

    days: list[VendorHoursDayIn]

    @model_validator(mode="after")
    def _seven_unique_days(self) -> "VendorHoursUpdateIn":
        if len(self.days) != 7:
            raise ValueError("days must contain exactly 7 entries (one per weekday)")
        seen = {d.day_of_week for d in self.days}
        if seen != {0, 1, 2, 3, 4, 5, 6}:
            raise ValueError("days must cover day_of_week 0..6 exactly once each")
        return self


class VendorHoursDayOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    day_of_week: int
    is_closed: bool
    open_time: time | None
    close_time: time | None
