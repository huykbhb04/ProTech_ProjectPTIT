"""Versioned, segment-specific V6 feature contracts."""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
import hashlib
import json
from pathlib import Path
from typing import Any, Mapping


SEMANTIC_STATES = (
    "observed",
    "missing",
    "unknown",
    "inferred",
    "conflicting",
    "unverified",
)


@dataclass(frozen=True)
class FeatureSpec:
    name: str
    dtype: str
    role: str
    nullable: bool
    source: str
    missing_policy: str
    provenance_policy: str


@dataclass(frozen=True)
class FeatureProfile:
    profile_id: str
    ordered_features: tuple[str, ...]
    categorical_features: tuple[str, ...]
    numerical_features: tuple[str, ...]
    feature_specs: tuple[FeatureSpec, ...]
    derived_features: tuple[str, ...] = ()
    target_derived_features: tuple[str, ...] = ()
    provenance_fields: tuple[str, ...] = ()
    category_policy: str = "missing categorical values become unknown at model boundary"
    missing_policy: str = "numeric missing values remain NaN; semantic state remains in provenance"
    provenance_policy: str = "retain source, confidence, and semantic state; never fabricate values"
    target_transformation: str = "log1p_price_vnd"

    def __post_init__(self) -> None:
        ordered = set(self.ordered_features)
        if ordered != set(self.categorical_features) | set(self.numerical_features) | set(self.target_derived_features):
            raise ValueError(f"profile {self.profile_id} has inconsistent feature partitions")
        if len(self.ordered_features) != len(ordered):
            raise ValueError(f"profile {self.profile_id} contains duplicate features")
        spec_names = tuple(spec.name for spec in self.feature_specs)
        if spec_names != self.ordered_features:
            raise ValueError(f"profile {self.profile_id} feature specs do not match order")
        if any(state not in SEMANTIC_STATES for state in self.semantic_states):
            raise ValueError("unsupported semantic state")

    semantic_states: tuple[str, ...] = SEMANTIC_STATES

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class V6FeatureContract:
    version: str
    profiles: Mapping[str, FeatureProfile]

    def profile(self, profile_id: str) -> FeatureProfile:
        try:
            return self.profiles[profile_id]
        except KeyError as exc:
            raise KeyError(f"unknown V6 feature profile: {profile_id}") from exc

    def payload(self, profile_id: str) -> dict[str, Any]:
        return {"version": self.version, "profile": self.profile(profile_id).to_dict()}

    def fingerprint(self, profile_id: str) -> str:
        encoded = json.dumps(
            self.payload(profile_id),
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        return hashlib.sha256(encoded).hexdigest()

    def to_dict(self) -> dict[str, Any]:
        return {
            "version": self.version,
            "profiles": {name: profile.to_dict() for name, profile in self.profiles.items()},
        }

    def serialize(self, path: str | Path) -> None:
        destination = Path(path)
        payload = self.to_dict()
        payload["fingerprints"] = {
            name: self.fingerprint(name) for name in self.profiles
        }
        destination.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True),
            encoding="utf-8",
        )

    @classmethod
    def from_dict(cls, payload: Mapping[str, Any]) -> "V6FeatureContract":
        profiles: dict[str, FeatureProfile] = {}
        for name, raw in payload["profiles"].items():
            data = dict(raw)
            data["ordered_features"] = tuple(data["ordered_features"])
            data["categorical_features"] = tuple(data["categorical_features"])
            data["numerical_features"] = tuple(data["numerical_features"])
            data["derived_features"] = tuple(data.get("derived_features", ()))
            data["target_derived_features"] = tuple(data.get("target_derived_features", ()))
            data["provenance_fields"] = tuple(data.get("provenance_fields", ()))
            data["semantic_states"] = tuple(data.get("semantic_states", SEMANTIC_STATES))
            data["feature_specs"] = tuple(FeatureSpec(**spec) for spec in data["feature_specs"])
            profiles[name] = FeatureProfile(**data)
        contract = cls(version=str(payload["version"]), profiles=profiles)
        expected = payload.get("fingerprints", {})
        for name, fingerprint in expected.items():
            if contract.fingerprint(name) != fingerprint:
                raise ValueError(f"fingerprint mismatch for profile {name}")
        return contract

    @classmethod
    def load(cls, path: str | Path) -> "V6FeatureContract":
        return cls.from_dict(json.loads(Path(path).read_text(encoding="utf-8")))

    def assert_compatible(self, profile_id: str, fingerprint: str) -> None:
        actual = self.fingerprint(profile_id)
        if actual != fingerprint:
            raise ValueError(
                f"V6 contract fingerprint mismatch: expected {actual}, received {fingerprint}"
            )


def _specs(
    features: tuple[str, ...],
    categorical: tuple[str, ...],
    source: str = "trusted_v6_row",
) -> tuple[FeatureSpec, ...]:
    return tuple(
        FeatureSpec(
            name=name,
            dtype="category" if name in categorical else "float64",
            role="categorical" if name in categorical else "numeric",
            nullable=name not in categorical,
            source=source,
            missing_policy=("unknown_token_at_model_boundary" if name in categorical else "preserve_nan"),
            provenance_policy="field_source_confidence_state",
        )
        for name in features
    )


def _profile(
    profile_id: str,
    categorical: tuple[str, ...],
    numerical: tuple[str, ...],
    derived: tuple[str, ...] = (),
    target_derived: tuple[str, ...] = (),
) -> FeatureProfile:
    ordered = categorical + numerical + target_derived
    return FeatureProfile(
        profile_id=profile_id,
        ordered_features=ordered,
        categorical_features=categorical,
        numerical_features=numerical,
        feature_specs=_specs(ordered, categorical),
        derived_features=derived,
        target_derived_features=target_derived,
        provenance_fields=tuple(f"{name}_source" for name in ordered),
    )


CANDIDATE19 = _profile(
    "candidate19",
    ("property_type", "district"),
    (
        "area_m2", "bedrooms", "bathrooms", "floor", "total_floors",
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge",
    ),
)

ROOM = _profile(
    "room",
    ("property_type", "district", "ward_verified", "furniture_level", "alley_type"),
    (
        "area_m2", "bedrooms", "bathrooms", "floor", "total_floors",
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge", "amenity_score",
        "area_per_bedroom", "log_area",
    ),
    ("amenity_score", "area_per_bedroom", "log_area"),
    ("te_type_district", "te_type_dist_ward", "oof_ppm_dist", "oof_ppm_ward", "prior_price_dist", "prior_price_ward"),
)

MINI_APARTMENT_G1 = _profile(
    "mini_apartment_g1",
    ("property_type", "district", "ward_verified", "furniture_level", "alley_type"),
    (
        "area_m2", "bedrooms", "bathrooms", "floor", "total_floors",
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge", "amenity_score",
        "area_per_bedroom", "log_area",
    ),
    ("amenity_score", "area_per_bedroom", "log_area"),
    ("te_type_district", "te_type_dist_ward", "oof_ppm_dist", "oof_ppm_ward", "prior_price_dist", "prior_price_ward"),
)

APARTMENT = _profile(
    "apartment",
    ("property_type", "district", "ward_verified", "furniture_level"),
    (
        "area_m2", "bedrooms", "bathrooms", "floor", "total_floors",
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge", "amenity_score",
        "area_per_bedroom", "log_area",
    ),
    ("amenity_score", "area_per_bedroom", "log_area"),
    ("te_type_district", "te_type_dist_ward", "oof_ppm_dist", "oof_ppm_ward", "prior_price_dist", "prior_price_ward"),
)

HOUSE = _profile(
    "house",
    ("property_type", "district", "ward_verified", "alley_type"),
    (
        "area_m2", "bedrooms", "bathrooms", "floor", "total_floors",
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge", "amenity_score",
        "area_per_bedroom", "log_area",
    ),
    ("amenity_score", "area_per_bedroom", "log_area"),
    ("te_type_district", "te_type_dist_ward", "oof_ppm_dist", "oof_ppm_ward", "prior_price_dist", "prior_price_ward"),
)


V6_FOUNDATION_CONTRACT = V6FeatureContract(
    version="v6_foundation_3",
    profiles={
        profile.profile_id: profile
        for profile in (CANDIDATE19, ROOM, MINI_APARTMENT_G1, APARTMENT, HOUSE)
    },
)
