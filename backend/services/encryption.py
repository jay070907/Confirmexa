"""
Encryption service for secure credential storage.
Uses Fernet symmetric encryption from the cryptography library.
Credentials are encrypted at rest and decrypted only in-memory when needed.
"""

import json
import logging
from pathlib import Path
from cryptography.fernet import Fernet, InvalidToken

from backend.config import Config

logger = logging.getLogger(__name__)


def _get_or_create_key():
    """
    Get existing encryption key or generate a new one.
    The key is stored in a local file (DATA_DIR/.key).
    """
    key_path = Config.ENCRYPTION_KEY_PATH
    if key_path.exists():
        key = key_path.read_bytes().strip()
        logger.debug("Loaded existing encryption key.")
        return key
    else:
        key = Fernet.generate_key()
        Config.ensure_directories()
        key_path.write_bytes(key)
        logger.info("Generated new encryption key.")
        return key


def _get_fernet():
    """Get a Fernet instance using the stored key."""
    key = _get_or_create_key()
    return Fernet(key)


def encrypt_credentials(credentials: dict) -> bool:
    """
    Encrypt and save credentials to disk.

    Args:
        credentials: Dict containing 'email' and 'app_password'.

    Returns:
        True if saved successfully.
    """
    try:
        f = _get_fernet()
        data = json.dumps(credentials).encode('utf-8')
        encrypted = f.encrypt(data)

        Config.ensure_directories()
        Config.CONFIG_ENC_PATH.write_bytes(encrypted)
        logger.info("Credentials encrypted and saved successfully.")
        return True

    except Exception as e:
        logger.error(f"Failed to encrypt credentials: {e}")
        return False


def decrypt_credentials() -> dict | None:
    """
    Read and decrypt stored credentials.

    Returns:
        Dict with 'email' and 'app_password', or None if not configured / error.
    """
    config_path = Config.CONFIG_ENC_PATH
    if not config_path.exists():
        logger.warning("No encrypted config file found. Credentials not configured.")
        return None

    try:
        f = _get_fernet()
        encrypted = config_path.read_bytes()
        decrypted = f.decrypt(encrypted)
        credentials = json.loads(decrypted.decode('utf-8'))
        logger.debug("Credentials decrypted successfully.")
        return credentials

    except InvalidToken:
        logger.error("Failed to decrypt credentials — invalid key or corrupted file.")
        return None
    except Exception as e:
        logger.error(f"Failed to decrypt credentials: {e}")
        return None


def has_credentials() -> bool:
    """Check if encrypted credentials file exists."""
    return Config.CONFIG_ENC_PATH.exists()


def delete_credentials() -> bool:
    """Delete stored credentials."""
    try:
        if Config.CONFIG_ENC_PATH.exists():
            Config.CONFIG_ENC_PATH.unlink()
            logger.info("Credentials deleted.")
        return True
    except Exception as e:
        logger.error(f"Failed to delete credentials: {e}")
        return False
