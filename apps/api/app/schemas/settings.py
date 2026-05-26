from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class PlatformSettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    free_cancellation_hours: int
    late_cancellation_fee_cents: int
    late_cancellation_fee_currency: str


class PlatformSettingsUpdateIn(BaseModel):
    free_cancellation_hours: Annotated[int | None, Field(ge=0, le=168)] = None
    late_cancellation_fee_cents: Annotated[int | None, Field(ge=0)] = None
    late_cancellation_fee_currency: Annotated[
        str | None, Field(min_length=3, max_length=3)
    ] = None
