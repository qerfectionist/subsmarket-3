from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from subsmarket.catalog.service import import_family_services, list_family_services
from subsmarket.core.database import Base
from subsmarket.models import import_models

CATALOG_FILE = Path(__file__).resolve().parents[2] / "data" / "family-services.json"


@pytest.fixture()
def db() -> Iterator[Session]:
    import_models()
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with SessionLocal() as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


def test_family_catalog_keeps_subscriptions_and_tariffs_separate(db: Session) -> None:
    imported = import_family_services(db, CATALOG_FILE, activate_demo=False)

    subscriptions = list_family_services(db, family_type="subscription")
    tariffs = list_family_services(db, family_type="tariff")

    assert imported > 0
    assert subscriptions
    assert tariffs
    assert all(service.family_type == "subscription" for service in subscriptions)
    assert all(service.family_type == "tariff" for service in tariffs)
    tariff_slugs = {service.slug for service in tariffs}
    assert tariff_slugs == {
        "beeline-family-tariff",
        "tele2-family-tariff",
        "altel-family-tariff",
        "activ-family-tariff",
    }
    assert "kcell-family-tariff" not in tariff_slugs
    subscription_slugs = {service.slug for service in subscriptions}
    assert "apple-one" in subscription_slugs
    assert "ilook-tv" not in subscription_slugs
    assert "awax" not in subscription_slugs
    assert "disney-plus" not in subscription_slugs
    apple_one = next(
        service for service in subscriptions if service.slug == "apple-one"
    )
    assert apple_one.max_members == 6
    assert apple_one.service_metadata["included_services"] == [
        "iCloud+",
        "Apple Music",
        "Apple TV+",
        "Apple Arcade",
    ]
    assert apple_one.service_metadata["join_contact"] == "apple_id"
    icloud = next(
        service for service in subscriptions if service.slug == "icloud-plus-2tb"
    )
    assert icloud.variant is None
    assert "included_services" not in icloud.service_metadata
    assert icloud.service_metadata["join_contact"] == "apple_id"
    seats = {service.slug: service.max_members for service in subscriptions}
    assert all(2 <= seat_limit <= 8 for seat_limit in seats.values())
    assert seats["yandex-plus"] == 4
    assert seats["ivi"] == 5
    assert seats["youtube-premium"] == 6
    assert seats["okko"] == 5
    assert seats["crunchyroll"] == 4
    assert seats["mybook-premium"] == 3
    assert seats["kaspersky-standard"] == 5
    assert seats["kaspersky-vpn"] == 5
    assert seats["adguard-vpn"] == 8
    activ = next(s for s in tariffs if s.slug == "activ-family-tariff")
    assert activ.max_members == 7
    assert "Семейный 5+" in activ.service_metadata["tariff_hints"]
    assert any("Kcell" in rule for rule in activ.service_metadata["rules"])
    assert all(service.category == "mobile_tariffs" for service in tariffs)
    assert all(service.supported_periods == ["monthly"] for service in tariffs)


def test_catalog_rejects_unsupported_family_type(db: Session, tmp_path: Path) -> None:
    catalog_file = tmp_path / "bad-catalog.json"
    catalog_file.write_text(
        """
        {
          "services": [
            {
              "id": "bad-service",
              "name": "Bad Service",
              "family_type": "marketplace",
              "category": "bad",
              "status": "active"
            }
          ]
        }
        """,
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="Unsupported family_type"):
        import_family_services(db, catalog_file)
