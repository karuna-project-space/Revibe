from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PlatformSettings(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Single-row table of platform-wide knobs editable by super-admins.

    The codebase always reads via ``app.services.settings.get_settings()``,
    which inserts the default row on first read so the column defaults
    double as runtime defaults.
    """

    __tablename__ = "platform_settings"

    # Cancellation policy ------------------------------------------------
    free_cancellation_hours: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default="2", default=2
    )
    # Fixed late-cancellation fee in minor units of `late_cancellation_fee_currency`.
    late_cancellation_fee_cents: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default="2000", default=2000
    )
    late_cancellation_fee_currency: Mapped[str] = mapped_column(
        String(3), nullable=False, server_default="USD", default="USD"
    )
