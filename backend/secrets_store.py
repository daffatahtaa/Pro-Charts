"""Saved account passwords live in the operating system's credential store (Windows Credential
Manager, macOS Keychain, Secret Service), never in the app's database."""
import logging
from typing import Optional

import keyring

logger = logging.getLogger("secrets_store")

SERVICE = "pro-charts-mt5"


def save_password(login: int, password: str) -> bool:
    """True only once the store has given the password back."""
    try:
        keyring.set_password(SERVICE, str(login), password)
        saved = keyring.get_password(SERVICE, str(login)) == password
    except Exception as exc:  # the store is an OS service and can fail in many ways
        logger.warning("System keyring error: %s", type(exc).__name__)
        saved = False
    if not saved:
        logger.warning("The password for account %s was not saved: no usable system keyring.", login)
    return saved


def load_password(login: int) -> Optional[str]:
    try:
        return keyring.get_password(SERVICE, str(login))
    except Exception:
        return None


def delete_password(login: int) -> None:
    try:
        keyring.delete_password(SERVICE, str(login))
    except Exception:
        pass  # nothing was stored
