"""Local command-line entry point for SDK discovery and version checks."""

import argparse
from collections.abc import Sequence

from ._version import __version__


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m openenviro",
        description="OpenEnviro Python SDK (development foundation; simulation engines pending).",
    )
    parser.add_argument("--version", action="version", version=f"OpenEnviro SDK {__version__}")
    parser.parse_args(argv)
    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
