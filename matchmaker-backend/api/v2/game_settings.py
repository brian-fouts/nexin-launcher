"""Settings schema (spec §3, D1): a small field list. Validates a game's schema and a player's choices."""
TYPES = ("choice", "boolean", "number")


class SettingsError(ValueError):
    pass


def validate_schema(schema) -> list:
    if schema is None:
        return []
    if not isinstance(schema, list):
        raise SettingsError("settings_schema must be a list.")
    keys = set()
    for f in schema:
        if not isinstance(f, dict) or not f.get("key") or f.get("type") not in TYPES:
            raise SettingsError("Each setting needs a key and a type (choice, boolean or number).")
        if f["key"] in keys:
            raise SettingsError(f"Duplicate setting {f['key']}.")
        keys.add(f["key"])
        if f["type"] == "choice" and (not isinstance(f.get("choices"), list) or not f["choices"]):
            raise SettingsError(f"Setting {f['key']} needs choices.")
        if "default" in f:
            validate_value(f, f["default"])
    return schema


def validate_value(field, value):
    t = field["type"]
    if t == "choice":
        if value not in field["choices"]:
            raise SettingsError(f"{field['key']}: pick one of {field['choices']}.")
    elif t == "boolean":
        if not isinstance(value, bool):
            raise SettingsError(f"{field['key']}: must be true or false.")
    elif t == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise SettingsError(f"{field['key']}: must be a number.")
        if "min" in field and value < field["min"] or "max" in field and value > field["max"]:
            raise SettingsError(f"{field['key']}: out of range.")
    return value


def resolve(schema: list, submitted) -> dict:
    """Return the full settings for a new session: submitted values, defaults for the rest."""
    submitted = submitted or {}
    if not isinstance(submitted, dict):
        raise SettingsError("settings must be an object.")
    by_key = {f["key"]: f for f in schema}
    unknown = set(submitted) - set(by_key)
    if unknown:
        raise SettingsError(f"Unknown setting(s): {sorted(unknown)}.")
    out = {}
    for key, f in by_key.items():
        if key in submitted:
            out[key] = validate_value(f, submitted[key])
        elif "default" in f:
            out[key] = f["default"]
        else:
            raise SettingsError(f"{key} is required.")
    return out
