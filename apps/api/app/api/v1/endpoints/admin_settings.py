from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from app.api.deps import CurrentAdmin, DbSession
from app.schemas.cancellation import CancellationFeeOut, FeeStatus, WaiveFeeIn
from app.schemas.settings import PlatformSettingsOut, PlatformSettingsUpdateIn
from app.services import cancellation as cancel_svc
from app.services import settings as settings_svc

router = APIRouter()


# ---- settings -------------------------------------------------------------


@router.get("/settings", response_model=PlatformSettingsOut)
async def get_platform_settings(
    admin: CurrentAdmin, db: DbSession
) -> PlatformSettingsOut:
    row = await settings_svc.get_settings(db)
    await db.commit()
    return PlatformSettingsOut.model_validate(row)


@router.patch("/settings", response_model=PlatformSettingsOut)
async def update_platform_settings(
    payload: PlatformSettingsUpdateIn, admin: CurrentAdmin, db: DbSession
) -> PlatformSettingsOut:
    row = await settings_svc.update_settings(
        db,
        free_cancellation_hours=payload.free_cancellation_hours,
        late_cancellation_fee_cents=payload.late_cancellation_fee_cents,
        late_cancellation_fee_currency=payload.late_cancellation_fee_currency,
    )
    await db.commit()
    return PlatformSettingsOut.model_validate(row)


# ---- cancellation fees ---------------------------------------------------


@router.get("/cancellation-fees", response_model=list[CancellationFeeOut])
async def list_cancellation_fees(
    admin: CurrentAdmin,
    db: DbSession,
    status_filter: Annotated[FeeStatus | None, Query(alias="status")] = None,
) -> list[CancellationFeeOut]:
    fees = await cancel_svc.list_all_fees(db, status_filter)
    return [CancellationFeeOut.model_validate(f) for f in fees]


@router.post("/cancellation-fees/{fee_id}/waive", response_model=CancellationFeeOut)
async def waive_cancellation_fee(
    fee_id: UUID,
    payload: WaiveFeeIn,
    admin: CurrentAdmin,
    db: DbSession,
) -> CancellationFeeOut:
    try:
        fee = await cancel_svc.waive_fee(
            db, fee_id=fee_id, admin_id=admin.id, reason=payload.reason
        )
    except cancel_svc.BookingNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except cancel_svc.BookingNotCancellable as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    return CancellationFeeOut.model_validate(fee)
