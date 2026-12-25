"""Secure password hashing (bcrypt), Supabase JWKS JWT verification, and local JWT helpers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from jwt import PyJWKClient

from config import (
    JWT_ALGORITHM,
    JWT_EXPIRE_MINUTES,
    JWT_SECRET,
    SUPABASE_JWT_AUDIENCE,
    SUPABASE_URL,
)

_jwks_client: Optional[PyJWKClient] = None


def _get_supabase_jwks_client() -> Optional[PyJWKClient]:
    global _jwks_client
    if not SUPABASE_URL:
        return None
    if _jwks_client is None:
        jwks_url = f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
        _jwks_client = PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)
    return _jwks_client


def hash_password(raw_password: str) -> str:
    """Hash a plaintext password using bcrypt with a random salt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(raw_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(raw_password: str, stored_hash: str) -> bool:
    """Verify plaintext password against bcrypt hash (never logs or stores plaintext)."""
    try:
        return bcrypt.checkpw(raw_password.encode("utf-8"), stored_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, email: str, is_demo: bool = False) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "demo": is_demo,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=JWT_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        return None


def verify_supabase_token(token: str) -> Optional[dict]:
    """
    Verify a Supabase Auth access JWT against the project's JWKS endpoint.
    Never uses user-editable `user_metadata` claims for authorization.
    Returns `{"sub": uid, "email": email, "provider": "supabase"}` or None.
    """
    client = _get_supabase_jwks_client()
    if client is None:
        return None
    try:
        signing_key = client.get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256", "EdDSA"],
            audience=SUPABASE_JWT_AUDIENCE,
            issuer=f"{SUPABASE_URL}/auth/v1",
            options={"require": ["sub", "exp", "aud", "iss"]},
        )
        sub = claims.get("sub")
        if not sub:
            return None
        # Only trust verified top-level claims (never user_metadata for authz)
        return {
            "sub": str(sub),
            "email": str(claims.get("email") or "").lower().strip(),
            "provider": "supabase",
        }
    except Exception:
        return None
