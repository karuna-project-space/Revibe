"""Promote a user to admin role by phone number.

Usage:
    uv run python scripts/promote_admin.py +14155559999
"""
import asyncio
import sys

from sqlalchemy import select

from app.db.models.user import User
from app.db.session import SessionLocal


async def main(phone: str) -> int:
    async with SessionLocal() as db:
        user = await db.scalar(select(User).where(User.phone == phone))
        if user is None:
            print(f"No user with phone {phone}. Have them sign in via OTP once first.")
            return 1
        user.role = "admin"
        user.is_verified = True
        await db.commit()
        print(f"User {phone} ({user.id}) is now an admin.")
        return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: promote_admin.py <E.164 phone>")
        raise SystemExit(2)
    raise SystemExit(asyncio.run(main(sys.argv[1])))
