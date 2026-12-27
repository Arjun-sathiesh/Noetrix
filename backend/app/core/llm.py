from typing import Any
from app.core.config import get_settings


def has_llm_credentials() -> bool:
    settings = get_settings()
    if settings.llm_provider.lower() == "gemini":
        key = settings.gemini_api_key
        return bool(key and key != "your_gemini_api_key_here")
    return False


def get_llm(temperature: float = 0.0) -> Any | None:
    """
    Provider-agnostic LLM factory defaulting to Google Gemini.
    Returns None when no API key is configured so agents can fall back
    cleanly during offline development or unit tests.
    """
    settings = get_settings()
    provider = settings.llm_provider.lower()

    if provider == "gemini":
        if not has_llm_credentials():
            return None
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=settings.gemini_model,
            google_api_key=settings.gemini_api_key,
            temperature=temperature,
        )

    raise ValueError(
        f"Unsupported LLM_PROVIDER: {settings.llm_provider!r}. "
        "Supported: 'gemini' (add other providers here as needed)."
    )
