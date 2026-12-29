import os
from functools import lru_cache
from pathlib import Path
from dotenv import load_dotenv
from pydantic_settings import BaseSettings

_AI_SERVICE_DIR = Path(__file__).resolve().parents[2]
_ROOT_DIR = _AI_SERVICE_DIR.parent

load_dotenv(_AI_SERVICE_DIR / ".env")
load_dotenv(_ROOT_DIR / ".env")


class Settings(BaseSettings):
    APP_NAME: str = "DILG-AID AI Service"
    AI_HOST: str = "127.0.0.1"
    AI_PORT: int = 8001
    STORAGE_ROOT: str = "../storage"
    AI_SERVICE_INTERNAL_KEY: str = "dev-internal-service-key-change-me"
    TESSERACT_CMD: str = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    AI_CLASSIFIER_MODEL: str = "typeform/distilbert-base-uncased-mnli"
    AI_SUMMARIZER_MODEL: str = "Falconsai/text_summarization"
    AI_CONFIDENCE_THRESHOLD: float = 0.65
    AI_ENABLE_TRANSFORMERS: bool = True
    AI_DEVICE: str = "auto"

    @property
    def resolved_storage_root(self) -> Path:
        raw = Path(self.STORAGE_ROOT)
        if raw.is_absolute():
            return raw.resolve()
        candidate = (_AI_SERVICE_DIR / raw).resolve()
        if candidate.exists():
            return candidate
        return (_ROOT_DIR / "storage").resolve()


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


def resolve_safe_storage_file(relative_or_abs_path: str) -> Path:
    root = get_settings().resolved_storage_root
    p = Path(relative_or_abs_path)
    candidate = p.resolve() if p.is_absolute() else (root / p).resolve()
    if candidate != root and root not in candidate.parents:
        raise ValueError("Storage path escapes authorized STORAGE_ROOT")
    return candidate
