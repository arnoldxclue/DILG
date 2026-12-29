import hmac
from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.schemas.analysis import AnalyzeRequest, AnalyzeResponse
from app.services.analyzer import run_document_analysis
from app.utils.config import get_settings

router = APIRouter(prefix="/api/v1", tags=["AI Document Analysis"])


def verify_internal_key(x_internal_service_key: str = Header(default="")) -> None:
    expected = get_settings().AI_SERVICE_INTERNAL_KEY
    if not x_internal_service_key or not hmac.compare_digest(x_internal_service_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service key",
        )


@router.post("/analyze", response_model=AnalyzeResponse, dependencies=[Depends(verify_internal_key)])
def analyze_document(payload: AnalyzeRequest) -> AnalyzeResponse:
    try:
        return run_document_analysis(payload)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Document analysis failed: {exc}",
        ) from exc
