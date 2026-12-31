"""Which environment this service runs in, checked in one place before anything else starts.

local       a developer's computer; every setting has a default
demo        draft rules, shown as such, on the local network (app/scripts/demo_service.py)
staging     a rehearsal of production: same image, same checks, its own keys and database
production  what people use

staging and production are "servers": there a missing, misspelt or contradictory setting stops the start. A service that
does not start is noticed at once; one that runs with a wrong setting is noticed by the people using it."""
import ipaddress
import os
from collections.abc import Mapping
from dataclasses import dataclass

ENVIRONMENTS = ("local", "demo", "staging", "production")
SERVERS = frozenset({"staging", "production"})
DEFAULT_RATE_LIMIT = "60"
_KNOWN = frozenset({
    "NUTRISCAN_ENV", "NUTRISCAN_GIT_REVISION", "NUTRISCAN_DATA_DIR", "NUTRISCAN_RATE_LIMIT_PER_MINUTE",
    "NUTRISCAN_PRODUCTS_DSN", "NUTRISCAN_QDRANT_URL", "NUTRISCAN_QDRANT_TIMEOUT_SECONDS", "NUTRISCAN_LLM_PROVIDER",
    "NUTRISCAN_LLM_API_KEY", "NUTRISCAN_LLM_DATA_AGREEMENT", "NUTRISCAN_LLM_EFFORT", "NUTRISCAN_LLM_MODEL",
    "NUTRISCAN_WORDS_API_KEY", "NUTRISCAN_WORDS_MODEL", "NUTRISCAN_WORDS_PER_DAY",
    "NUTRISCAN_PACKS_API_KEY", "NUTRISCAN_PACKS_MODEL", "NUTRISCAN_PACKS_DSN", "NUTRISCAN_PACKS_PER_DAY",
    "NUTRISCAN_LISTS_API_KEY", "NUTRISCAN_LISTS_MODEL", "NUTRISCAN_LISTS_PER_DAY",
})      # NUTRISCAN_RULES_FILE is left out on purpose: a server reads only the product table


class SettingsError(RuntimeError):
    """Lists the settings to correct. Never holds a value: it may be a password."""


@dataclass(frozen=True)
class Settings:
    environment: str
    rate_limit_per_minute: int

    @property
    def is_server(self) -> bool:
        return self.environment in SERVERS


def _names_a_proxy(value: str) -> bool:
    try:
        networks = [ipaddress.ip_network(part.strip()) for part in value.split(",")]
    except ValueError:
        return False                               # "", "*" and names
    return all(network.prefixlen > 0 for network in networks)


def load(environ: Mapping[str, str] | None = None) -> Settings:
    environ = os.environ if environ is None else environ
    environment = environ.get("NUTRISCAN_ENV", "").strip() or "local"
    problems = []
    if environment not in ENVIRONMENTS:
        problems.append(f"NUTRISCAN_ENV must be one of {', '.join(ENVIRONMENTS)}")
    try:
        rate_limit = int(environ.get("NUTRISCAN_RATE_LIMIT_PER_MINUTE", DEFAULT_RATE_LIMIT))
        if rate_limit < 0:
            raise ValueError
    except ValueError:
        rate_limit = 0
        problems.append("NUTRISCAN_RATE_LIMIT_PER_MINUTE must be a whole number, 0 or more")
    else:
        if environment in SERVERS and rate_limit == 0:
            problems.append("NUTRISCAN_RATE_LIMIT_PER_MINUTE must not be 0 (off) on a server")

    for name in ("NUTRISCAN_PRODUCTS_DSN", "NUTRISCAN_PACKS_DSN"):
        if any(f"nutriscan_{other}" in environ.get(name, "") for other in ENVIRONMENTS if other != environment):
            problems.append(f"{name} points to the database of another environment")

    if environment in SERVERS:
        if environ.get("NUTRISCAN_GIT_REVISION", "").strip() in ("", "nogit"):
            problems.append("NUTRISCAN_GIT_REVISION must name the commit the image was built from")
        if not _names_a_proxy(environ.get("FORWARDED_ALLOW_IPS", "")):
            problems.append("FORWARDED_ALLOW_IPS must be the proxy's own network (not '*'), or the rate limit sees the "
                            "wrong address")
        problems += [f"{name} is not a setting a server accepts (misspelt?)" for name in sorted(environ)
                     if name.startswith("NUTRISCAN_") and name not in _KNOWN]
    if problems:
        raise SettingsError(f"settings for '{environment if environment in ENVIRONMENTS else '?'}': " + "; ".join(problems))
    return Settings(environment, rate_limit)
