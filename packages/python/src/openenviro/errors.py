"""Public exceptions for the OpenEnviro Python SDK."""


class OpenEnviroError(Exception):
    """Base exception for errors raised by the SDK."""


class ValidationError(OpenEnviroError, ValueError):
    """An input violates the numerical or structural contract of a model."""
