from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class CategoryCandidate(BaseModel):
    id: str
    code: str
    name: str
    description: Optional[str] = None
    classification_keywords: List[str] = Field(default_factory=list)


class AnalyzeRequest(BaseModel):
    document_id: str
    file_path: str = Field(..., description="Relative path inside STORAGE_ROOT or safe path")
    mime_type: str
    original_file_name: Optional[str] = None
    categories: List[CategoryCandidate] = Field(default_factory=list)
    confidence_threshold: float = Field(default=0.65, ge=0.05, le=0.99)
    enable_transformers: Optional[bool] = None


class StructuredSummary(BaseModel):
    main_subject: str
    important_activities: str
    reporting_period: str
    relevant_dates: str
    identified_programs: str
    key_information: str
    important_observations: str
    verification_warning: str = (
        "AI-generated summary is an assistive draft only and requires verification by authorized DILG personnel."
    )


class ExtractedMetadata(BaseModel):
    document_title: Optional[str] = None
    reporting_period: Optional[str] = None
    date: Optional[str] = None
    lgu_name: Optional[str] = None
    document_category: Optional[str] = None
    program_name: Optional[str] = None
    reference_numbers: List[str] = Field(default_factory=list)


class CategoryScoreItem(BaseModel):
    category_id: Optional[str] = None
    label: str
    score: float


class SupportingEvidence(BaseModel):
    method: str
    top_candidates: List[CategoryScoreItem] = Field(default_factory=list)
    matched_keywords: List[str] = Field(default_factory=list)
    supporting_snippets: List[str] = Field(default_factory=list)
    explanation: str


class PageTelemetry(BaseModel):
    page_number: int
    method: str
    word_count: int
    char_count: int
    confidence: Optional[float] = None
    needs_review: bool = False


class AnalyzeResponse(BaseModel):
    ocr_status: str
    extraction_method: str
    page_count: int
    page_details: List[PageTelemetry] = Field(default_factory=list)
    extracted_text: str
    ocr_confidence: Optional[float] = None
    predicted_category_id: Optional[str] = None
    predicted_category_label: str
    confidence_score: float
    is_low_confidence: bool
    supporting_evidence: SupportingEvidence
    summary_text: str
    structured_summary: StructuredSummary
    extracted_metadata: ExtractedMetadata
    model_identifier: str
    model_version: str
    processing_duration_ms: int
    warnings: List[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    tesseract_available: bool
    tesseract_version: Optional[str] = None
    pymupdf_available: bool
    opencv_available: bool
    transformers_available: bool
    transformers_enabled: bool
    classifier_model: str
    summarizer_model: str
    model_details: Dict[str, Any] = Field(default_factory=dict)
