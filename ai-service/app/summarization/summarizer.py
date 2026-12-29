import logging
import re
import threading
from typing import List, Optional, Tuple

from app.schemas.analysis import ExtractedMetadata, StructuredSummary
from app.utils.config import get_settings

logger = logging.getLogger(__name__)

NOT_FOUND = "Not found in document."

_summ_lock = threading.Lock()
_summ_tokenizer = None
_summ_model = None
_summ_load_failed = False


def _get_seq2seq_summarizer():
    """Load Seq2Seq summarizer directly (compatible with Transformers v5 where pipeline('summarization') was removed)."""
    global _summ_tokenizer, _summ_model, _summ_load_failed
    settings = get_settings()
    if not settings.AI_ENABLE_TRANSFORMERS or _summ_load_failed:
        return None, None
    if _summ_model is not None and _summ_tokenizer is not None:
        return _summ_tokenizer, _summ_model

    with _summ_lock:
        if _summ_model is not None and _summ_tokenizer is not None:
            return _summ_tokenizer, _summ_model
        if _summ_load_failed:
            return None, None
        try:
            import torch
            from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

            tokenizer = AutoTokenizer.from_pretrained(settings.AI_SUMMARIZER_MODEL)
            model = AutoModelForSeq2SeqLM.from_pretrained(settings.AI_SUMMARIZER_MODEL)
            if settings.AI_DEVICE == "cuda" or (settings.AI_DEVICE == "auto" and torch.cuda.is_available()):
                model = model.to("cuda")
            model.eval()
            _summ_tokenizer = tokenizer
            _summ_model = model
            return _summ_tokenizer, _summ_model
        except Exception as exc:
            logger.warning("Failed to load Seq2Seq summarizer (%s); using extractive fallback: %s", settings.AI_SUMMARIZER_MODEL, exc)
            _summ_load_failed = True
            return None, None


def _split_sentences(text: str) -> List[str]:
    cleaned_lines = [
        ln for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("--- Page")
    ]
    joined = " ".join(cleaned_lines)
    sentences = re.split(r"(?<=[.!?])\s+", joined)
    return [s.strip() for s in sentences if len(s.strip()) >= 20]


def _extractive_key_points(sentences: List[str], limit: int = 3) -> str:
    if not sentences:
        return NOT_FOUND
    keywords = {
        "report", "accomplishment", "activity", "activities", "program", "project",
        "budget", "fund", "compliance", "resolved", "submitted", "implemented",
        "monitoring", "evaluation", "beneficiaries", "iloilo", "lgu", "municipality",
    }
    scored = []
    for idx, sent in enumerate(sentences[:40]):
        words = re.findall(r"[a-z]+", sent.lower())
        hits = sum(1 for w in words if w in keywords)
        position_bonus = max(0.0, 1.0 - idx * 0.05)
        scored.append((hits + position_bonus, idx, sent))
    top = sorted(scored, key=lambda x: x[0], reverse=True)[:limit]
    ordered = [item[2] for item in sorted(top, key=lambda x: x[1])]
    return " ".join(ordered) if ordered else NOT_FOUND


def _collect_matching_sentences(sentences: List[str], patterns: List[str], limit: int = 3) -> str:
    matches: List[str] = []
    for sent in sentences:
        low = sent.lower()
        if any(p in low for p in patterns):
            matches.append(sent)
            if len(matches) >= limit:
                break
    return " ".join(matches) if matches else NOT_FOUND


def generate_grounded_summary(
    text: str,
    metadata: ExtractedMetadata,
    enable_transformers_override: Optional[bool] = None,
) -> Tuple[str, StructuredSummary, str]:
    settings = get_settings()
    if not text or len(text.strip()) < 20:
        empty_struct = StructuredSummary(
            main_subject=NOT_FOUND,
            important_activities=NOT_FOUND,
            reporting_period=NOT_FOUND,
            relevant_dates=NOT_FOUND,
            identified_programs=NOT_FOUND,
            key_information=NOT_FOUND,
            important_observations=NOT_FOUND,
        )
        return NOT_FOUND, empty_struct, "none"

    sentences = _split_sentences(text)
    extractive_summary = _extractive_key_points(sentences, limit=3)

    use_transformers = (
        enable_transformers_override
        if enable_transformers_override is not None
        else settings.AI_ENABLE_TRANSFORMERS
    )

    abstractive_text: Optional[str] = None
    summ_model_used = "extractive-sentence-scoring"

    if use_transformers and len(text.strip()) >= 120:
        tokenizer, model = _get_seq2seq_summarizer()
        if tokenizer is not None and model is not None:
            try:
                import torch

                snippet = " ".join(
                    ln for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("--- Page")
                )[:3000]
                if "t5" in settings.AI_SUMMARIZER_MODEL.lower() or "summarization" in settings.AI_SUMMARIZER_MODEL.lower():
                    snippet = f"summarize: {snippet}"
                inputs = tokenizer(snippet, max_length=512, truncation=True, return_tensors="pt")
                device = next(model.parameters()).device
                inputs = {k: v.to(device) for k, v in inputs.items()}
                with torch.no_grad():
                    summary_ids = model.generate(
                        **inputs,
                        max_new_tokens=150,
                        min_new_tokens=30,
                        num_beams=2,
                        no_repeat_ngram_size=3,
                        early_stopping=True,
                    )
                decoded = tokenizer.decode(summary_ids[0], skip_special_tokens=True).strip()
                if len(decoded) >= 20:
                    abstractive_text = decoded
                    summ_model_used = settings.AI_SUMMARIZER_MODEL
            except Exception as exc:
                logger.warning("Seq2Seq summarization failed; using extractive fallback: %s", exc)

    main_subject = metadata.document_title or (sentences[0] if sentences else NOT_FOUND)
    important_activities = _collect_matching_sentences(
        sentences,
        ["conduct", "implement", "activity", "activities", "training", "distributed", "completed", "held", "resolved", "inspected", "disbursed"],
        limit=3,
    )
    reporting_period = metadata.reporting_period or NOT_FOUND

    date_matches = re.findall(
        r"\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b",
        text,
        re.IGNORECASE,
    )
    relevant_dates = ", ".join(dict.fromkeys([d for d in ([metadata.date] + date_matches) if d])) or NOT_FOUND

    identified_programs = metadata.program_name or _collect_matching_sentences(
        sentences, ["program", "project", "sglg", "fdp", "bdrmc", "bdrrmc", "subaybayan"], limit=2
    )
    key_information = abstractive_text or extractive_summary
    important_observations = _collect_matching_sentences(
        sentences,
        ["delay", "pending", "variance", "issue", "challenge", "finding", "recommendation", "remark", "incomplete", "achieved", "exceeded", "compliance"],
        limit=2,
    )

    structured = StructuredSummary(
        main_subject=main_subject,
        important_activities=important_activities,
        reporting_period=reporting_period,
        relevant_dates=relevant_dates,
        identified_programs=identified_programs,
        key_information=key_information,
        important_observations=important_observations,
    )

    return key_information, structured, summ_model_used
