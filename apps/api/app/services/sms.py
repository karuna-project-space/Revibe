from abc import ABC, abstractmethod

import structlog

from app.core.config import settings

logger = structlog.get_logger()


class SMSProvider(ABC):
    @abstractmethod
    async def send_otp(self, phone: str, code: str) -> None: ...


class ConsoleSMSProvider(SMSProvider):
    """Dev-only: emits the OTP via structured logs instead of an SMS gateway."""

    async def send_otp(self, phone: str, code: str) -> None:
        logger.info("otp.sent", phone=phone, code=code, channel="console")


class TwilioSMSProvider(SMSProvider):
    """Stub for Twilio integration — wire up the actual client when keys are configured."""

    async def send_otp(self, phone: str, code: str) -> None:
        logger.info("otp.sent", phone=phone, channel="twilio")
        # TODO: integrate twilio.rest.Client(...).messages.create(...)


def get_sms_provider() -> SMSProvider:
    if settings.environment == "production":
        return TwilioSMSProvider()
    return ConsoleSMSProvider()
