import logging
import re
import threading
from typing import Dict, List, Optional, Tuple

from app.schemas.analysis import CategoryCandidate, CategoryScoreItem, SupportingEvidence
from app.utils.config import get_settings

logger = logging.getLogger(__name__)

_classifier_lock = threading.Lock()
_classifier_pipeline = None
_classifier_load_failed = False


def _get_zero_shot_pipeline():
    global _classifier_pipeline, _classifier_load_failed
    settings = get_settings()
    if not settings.AI_ENABLE_TRANSFORMERS or _classifier_load_failed:
        return None
    if _classifier_pipeline is not None:
        return _classifier_pipeline

    with _classifier_lock:
        if _classifier_pipeline is not None:
            return _classifier_pipeline
        if _classifier_load_failed:
            return None
        try:
            import torch
            from transformers import pipeline

            device_arg = 0 if (settings.AI_DEVICE == "cuda" or (settings.AI_DEVICE == "auto" and torch.cuda.is_available())) else -1
            _classifier_pipeline = pipeline(
                "zero-shot-classification",
                model=settings.AI_CLASSIFIER_MODEL,
                device=device_arg,
            )
            return _classifier_pipeline
        except Exception as exc:
            logger.warning("Failed to load Transformer classifier (%s); falling back to rule-based baseline: %s", settings.AI_CLASSIFIER_MODEL, exc)
            _classifier_load_failed = True
            return None


def _split_sentences(text: str) -> List[str]:
    raw = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [s.strip() for s in raw if len(s.strip()) >= 12]


def _rule_based_scores(
    text: str, categories: List[CategoryCandidate]
) -> Tuple[Dict[str, float], Dict[str, List[str]]]:
    lowered = text.lower()
    raw_scores: Dict[str, float] = {}
    matched_kw_map: Dict[str, List[str]] = {}

    for cat in categories:
        cues = list(cat.classification_keywords or [])
        cues.append(cat.name.lower())
        hits: List[str] = []
        score = 0.0
        for kw in cues:
            kw_clean = kw.strip().lower()
            if not kw_clean:
                continue
            occurrences = len(re.findall(rf"\b{re.escape(kw_clean)}\b", lowered))
            if occurrences > 0:
                hits.append(kw_clean)
                weight = 2.0 if kw_clean == cat.name.lower() else 1.0
                score += weight * min(occurrences, 4)
        raw_scores[cat.name] = score
        matched_kw_map[cat.name] = sorted(set(hits))

    total = sum(raw_scores.values())
    probs: Dict[str, float] = {}
    if total <= 0:
        uniform = round(1.0 / max(1, len(categories)), 4)
        for cat in categories:
            probs[cat.name] = uniform
    else:
        for cat in categories:
            # Cap single-heuristic dominance so rule-based alone remains conservative
            raw_ratio = raw_scores[cat.name] / total
            probs[cat.name] = round(min(0.92, raw_ratio), 4)
    return probs, matched_kw_map


def classify_document_text(
    text: str,
    categories: List[CategoryCandidate],
    confidence_threshold: float,
    enable_transformers_override: Optional[bool] = None,
) -> Tuple[Optional[str], str, float, bool, SupportingEvidence, str, str]:
    settings = get_settings()
    if not categories:
        return (
            None,
            "Other",
            0.0,
            True,
            SupportingEvidence(
                method="none",
                top_candidates=[],
                matched_keywords=[],
                supporting_snippets=[],
                explanation="No configured categories were provided for classification.",
            ),
            "unclassified",
            "1.0",
        )

    use_transformers = (
        enable_transformers_override
        if enable_transformers_override is not None
        else settings.AI_ENABLE_TRANSFORMERS
    )

    rule_probs, matched_kw_map = _rule_based_scores(text, categories)
    cat_by_name = {c.name: c for c in categories}

    model_id = "rule-based-keyword-baseline"
    model_version = "1.0.0"
    combined_scores: Dict[str, float] = dict(rule_probs)
    method_label = "rule_based_keyword_baseline"

    zs_pipe = _get_zero_shot_pipeline() if use_transformers else None
    if zs_pipe is not None and len(text.strip()) >= 20:
        try:
            excerpt = text[:1800]
            candidate_labels = [c.name for c in categories]
            result = zs_pipe(
                excerpt,
                candidate_labels=candidate_labels,
                hypothesis_template="This Philippine local government document is a {}.",
                multi_label=False,
            )
            model_id = settings.AI_CLASSIFIER_MODEL
            model_version = "transformers-zero-shot"
            method_label = "huggingface_zeroshot_plus_keyword_evidence"
            zs_map = {
                lbl: float(scr)
                for lbl, scr in zip(result.get("labels", []), result.get("scores", []))
            }
            for cat in categories:
                zs_score = zs_map.get(cat.name, 0.0)
                kw_bonus = 0.08 if matched_kw_map.get(cat.name) else 0.0
                combined_scores[cat.name] = round(min(0.99, zs_score * 0.92 + kw_bonus), 4)
        except Exception as exc:
            logger.warning("Zero-shot inference failed; using rule-based fallback: %s", exc)

    ranked = sorted(combined_scores.items(), key=lambda kv: kv[1], reverse=True)
    top_label, top_score = ranked[0]
    matched_cat = cat_by_name.get(top_label)

    # Penalize confidence if document text is too short to support reliable classification
    if len(text.strip()) < 40:
        top_score = min(top_score, 0.35)

    is_low_confidence = top_score < confidence_threshold
    matched_keywords = matched_kw_map.get(top_label, [])

    sentences = _split_sentences(text)
    snippets: List[str] = []
    if matched_keywords:
        for sent in sentences:
            s_low = sent.lower()
            if any(kw in s_low for kw in matched_keywords):
                snippets.append(sent[:240])
                if len(snippets) >= 3:
                    break
    if not snippets and sentences:
        snippets = [s[:240] for s in sentences[:2]]

    top_candidates = [
        CategoryScoreItem(
            category_id=cat_by_name[lbl].id if lbl in cat_by_name else None,
            label=lbl,
            score=round(scr, 4),
        )
        for lbl, scr in ranked[:4]
    ]

    explanation = (
        f"Predicted '{top_label}' ({top_score:.1%} confidence) using {method_label}."
        + (f" Matched cues: {', '.join(matched_keywords[:6])}." if matched_keywords else " No explicit category keywords matched.")
        + (" Flagged as low confidence for mandatory manual review." if is_low_confidence else "")
    )

    evidence = SupportingEvidence(
        method=method_label,
        top_candidates=top_candidates,
        matched_keywords=matched_keywords,
        supporting_snippets=snippets,
        explanation=explanation,
    )

    return (
        matched_cat.id if matched_cat else None,
        top_label,
        round(top_score, 4),
        is_low_confidence,
        evidence,
        model_id,
        model_version,
    )
