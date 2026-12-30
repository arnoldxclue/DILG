import time

from app.classification.classifier import classify_document_text
from app.ocr.extractor import extract_text_from_file
from app.schemas.analysis import (
    AnalyzeRequest,
    AnalyzeResponse,
    ExtractedMetadata,
    PageTelemetry,
    StructuredSummary,
    SupportingEvidence,
)
from app.services.metadata_extractor import extract_metadata
from app.summarization.summarizer import NOT_FOUND, generate_grounded_summary
from app.utils.config import resolve_safe_storage_file


def run_document_analysis(req: AnalyzeRequest) -> AnalyzeResponse:
    started = time.perf_counter()
    resolved_path = resolve_safe_storage_file(req.file_path)

    extraction = extract_text_from_file(resolved_path, req.mime_type)
    warnings = list(extraction.warnings)

    if extraction.ocr_status == "FAILED" and len(extraction.extracted_text.strip()) < 15:
        duration_ms = int((time.perf_counter() - started) * 1000)
        return AnalyzeResponse(
            ocr_status="FAILED",
            extraction_method=extraction.extraction_method,
            page_count=extraction.page_count,
            page_details=[PageTelemetry(**p) for p in extraction.page_details],
            extracted_text=extraction.extracted_text,
            ocr_confidence=extraction.ocr_confidence,
            predicted_category_id=None,
            predicted_category_label="Other",
            confidence_score=0.0,
            is_low_confidence=True,
            supporting_evidence=SupportingEvidence(
                method="aborted_empty_text",
                explanation="Document contains insufficient readable text for classification or summarization.",
            ),
            summary_text=NOT_FOUND,
            structured_summary=StructuredSummary(
                main_subject=NOT_FOUND,
                important_activities=NOT_FOUND,
                reporting_period=NOT_FOUND,
                relevant_dates=NOT_FOUND,
                identified_programs=NOT_FOUND,
                key_information=NOT_FOUND,
                important_observations=NOT_FOUND,
            ),
            extracted_metadata=ExtractedMetadata(),
            model_identifier="ocr-only-aborted",
            model_version="1.0.0",
            processing_duration_ms=duration_ms,
            warnings=warnings,
        )

    (
        pred_cat_id,
        pred_cat_label,
        conf_score,
        is_low_conf,
        evidence,
        cls_model_id,
        cls_model_ver,
    ) = classify_document_text(
        text=extraction.extracted_text,
        categories=req.categories,
        confidence_threshold=req.confidence_threshold,
        enable_transformers_override=req.enable_transformers,
    )

    if is_low_conf:
        warnings.append(
            f"Classification confidence ({conf_score:.0%}) is below threshold ({req.confidence_threshold:.0%}); human verification required."
        )

    metadata = extract_metadata(extraction.extracted_text, predicted_category_label=pred_cat_label)
    summary_text, structured_summary, summ_model_used = generate_grounded_summary(
        text=extraction.extracted_text,
        metadata=metadata,
        enable_transformers_override=req.enable_transformers,
    )

    duration_ms = int((time.perf_counter() - started) * 1000)
    combined_model_id = f"{cls_model_id} + {summ_model_used}"

    return AnalyzeResponse(
        ocr_status=extraction.ocr_status,
        extraction_method=extraction.extraction_method,
        page_count=extraction.page_count,
        page_details=[PageTelemetry(**p) for p in extraction.page_details],
        extracted_text=extraction.extracted_text,
        ocr_confidence=extraction.ocr_confidence,
        predicted_category_id=pred_cat_id,
        predicted_category_label=pred_cat_label,
        confidence_score=conf_score,
        is_low_confidence=is_low_conf,
        supporting_evidence=evidence,
        summary_text=summary_text,
        structured_summary=structured_summary,
        extracted_metadata=metadata,
        model_identifier=combined_model_id,
        model_version=cls_model_ver,
        processing_duration_ms=duration_ms,
        warnings=warnings,
    )
