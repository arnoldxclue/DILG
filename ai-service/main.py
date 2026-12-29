from fastapi import FastAPI

from app.ocr.extractor import configure_tesseract
from app.routes.analyze import router as analyze_router
from app.schemas.analysis import HealthResponse
from app.utils.config import get_settings

settings = get_settings()

app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    description="Local OCR, classification, metadata extraction, and grounded summarization service for DILG-AID.",
)

app.include_router(analyze_router)


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check() -> HealthResponse:
    tess_ok, tess_ver = configure_tesseract()
    pymupdf_ok = True
    opencv_ok = True
    transformers_ok = True
    try:
        import pymupdf  # noqa: F401
    except Exception:
        pymupdf_ok = False
    try:
        import cv2  # noqa: F401
    except Exception:
        opencv_ok = False
    try:
        import transformers  # noqa: F401
    except Exception:
        transformers_ok = False

    return HealthResponse(
        status="ok",
        tesseract_available=tess_ok,
        tesseract_version=tess_ver,
        pymupdf_available=pymupdf_ok,
        opencv_available=opencv_ok,
        transformers_available=transformers_ok,
        transformers_enabled=settings.AI_ENABLE_TRANSFORMERS,
        classifier_model=settings.AI_CLASSIFIER_MODEL,
        summarizer_model=settings.AI_SUMMARIZER_MODEL,
        model_details={
            "confidence_threshold": settings.AI_CONFIDENCE_THRESHOLD,
            "storage_root": str(settings.resolved_storage_root),
        },
    )
