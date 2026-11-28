"""Utilitário CLI para gerar par de chaves VAPID (Web Push) para o arquivo .env."""

import base64
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid


def generate_vapid_keys() -> tuple[str, str]:
    vapid = Vapid()
    vapid.generate_keys()
    raw_pub = vapid.public_key.public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    public_b64 = base64.urlsafe_b64encode(raw_pub).rstrip(b"=").decode("ascii")

    raw_priv = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
    private_b64 = base64.urlsafe_b64encode(raw_priv).rstrip(b"=").decode("ascii")
    return public_b64, private_b64


if __name__ == "__main__":
    pub, priv = generate_vapid_keys()
    print(f"VAPID_PUBLIC_KEY={pub}")
    print(f"VAPID_PRIVATE_KEY={priv}")
