from __future__ import annotations

import argparse

from subsmarket.core.database import session_scope
from subsmarket.families.phone_index import backfill_payment_phone_hmacs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Backfill or recompute family_payment_requisites.phone_hmac "
            "(required after PAYMENT_REQUISITE_SECRET rotation)."
        )
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Recompute phone_hmac for all rows using the current active secret.",
    )
    parser.add_argument(
        "--reencrypt",
        action="store_true",
        help="Also re-encrypt encrypted_phone/recipient_name with the active secret.",
    )
    args = parser.parse_args(argv)

    with session_scope() as db:
        updated = backfill_payment_phone_hmacs(
            db,
            force_recompute=args.force,
            reencrypt=args.reencrypt,
        )
    print(f"Updated {updated} payment requisite row(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
