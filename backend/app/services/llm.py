"""Model allocation and bounded retries for the Groq free tier."""

import logging
import os
import time

from groq import RateLimitError
from langchain_groq import ChatGroq

from app.config import GROQ_API_KEY

logger = logging.getLogger(__name__)

PLANNER_MODEL = os.getenv("PLANNER_MODEL", "openai/gpt-oss-20b")
READER_MODEL = os.getenv("READER_MODEL", "qwen/qwen3.8-27b")
WRITER_MODEL = os.getenv("WRITER_MODEL", "openai/gpt-oss-120b")
CRITIC_MODEL = os.getenv("CRITIC_MODEL", "openai/gpt-oss-20b")

MAX_RETRY_WAIT = 30


def create_llm(model: str, *, temperature: float, max_tokens: int, timeout: int):
    return ChatGroq(
        model=model,
        api_key=GROQ_API_KEY,
        temperature=temperature,
        max_tokens=max_tokens,
        timeout=timeout,
        max_retries=0,
    )


def invoke_llm(llm, messages):
    """Retry a short rate-limit wait once; propagate longer quota failures."""
    model = llm.model_name
    options = {}
    if model in {"openai/gpt-oss-20b", "openai/gpt-oss-120b"}:
        options["reasoning_effort"] = "low"
    elif model == "qwen/qwen3.8-27b":
        options["reasoning_effort"] = "none"

    try:
        response = llm.invoke(messages, **options)
    except RateLimitError as exc:
        try:
            delay = float(exc.response.headers.get("retry-after", ""))
        except (ValueError, TypeError):
            raise exc
        if not 0 <= delay <= MAX_RETRY_WAIT:
            raise
        logger.warning("Groq rate limit for %s; retrying in %.1fs.", model, delay)
        time.sleep(delay + 0.5)
        response = llm.invoke(messages, **options)

    metadata = response.response_metadata
    logger.info("Groq model=%s usage=%s", model, metadata.get("token_usage"))
    if metadata.get("finish_reason") == "length":
        raise ValueError(f"{model} exhausted its completion token budget.")
    return response
