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
    from app.core.model_policy import cloud_allowed
    if not cloud_allowed.get():
        return None
    settings = get_settings()
    provider = settings.llm_provider.lower()

    if provider == "gemini":
        if not has_llm_credentials():
            return None
        try:
            from langchain_google_genai import ChatGoogleGenerativeAI

            return ChatGoogleGenerativeAI(
                model=settings.gemini_model,
                google_api_key=settings.gemini_api_key,
                temperature=temperature,
                timeout=30,
                max_retries=1,
                max_output_tokens=8192,
            )
        except Exception:
            # Invalid provider configuration must not disable local analysis.
            return None

    raise ValueError(
        f"Unsupported LLM_PROVIDER: {settings.llm_provider!r}. "
        "Supported: 'gemini' (add other providers here as needed)."
    )
