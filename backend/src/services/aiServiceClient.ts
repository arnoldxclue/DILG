import { env } from "../config/env";
import { ApiError } from "../utils/apiError";

export interface CategoryPayload {
  id: string;
  code: string;
  name: string;
  description: string | null;
  classification_keywords: string[];
}

export interface AiAnalyzeResponse {
  ocr_status: string;
  extraction_method: string;
  page_count: number;
  page_details?: Array<{
    page_number: number;
    method: string;
    word_count: number;
    char_count: number;
    confidence: number | null;
    needs_review: boolean;
  }>;
  extracted_text: string;
  ocr_confidence: number | null;
  predicted_category_id: string | null;
  predicted_category_label: string;
  confidence_score: number;
  is_low_confidence: boolean;
  supporting_evidence: Record<string, unknown>;
  summary_text: string;
  structured_summary: Record<string, unknown>;
  extracted_metadata: Record<string, unknown>;
  model_identifier: string;
  model_version: string;
  processing_duration_ms: number;
  warnings: string[];
}

export interface AiHealthStatus {
  reachable: boolean;
  status: string;
  tesseract_available?: boolean;
  tesseract_version?: string | null;
  transformers_available?: boolean;
  transformers_enabled?: boolean;
  classifier_model?: string;
  summarizer_model?: string;
  error?: string;
}

export async function checkAiServiceHealth(): Promise<AiHealthStatus> {
  try {
    const response = await fetch(`${env.AI_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) {
      return {
        reachable: false,
        status: "unhealthy",
        error: `AI service returned HTTP ${response.status}`
      };
    }
    const data = (await response.json()) as Record<string, unknown>;
    return {
      reachable: true,
      status: String(data.status ?? "ok"),
      tesseract_available: Boolean(data.tesseract_available),
      tesseract_version: (data.tesseract_version as string | null) ?? null,
      transformers_available: Boolean(data.transformers_available),
      transformers_enabled: Boolean(data.transformers_enabled),
      classifier_model: data.classifier_model as string | undefined,
      summarizer_model: data.summarizer_model as string | undefined
    };
  } catch (err) {
    return {
      reachable: false,
      status: "unreachable",
      error: err instanceof Error ? err.message : "AI service offline"
    };
  }
}

export async function requestDocumentAnalysis(payload: {
  document_id: string;
  file_path: string;
  mime_type: string;
  original_file_name: string;
  categories: CategoryPayload[];
  confidence_threshold: number;
}): Promise<AiAnalyzeResponse> {
  let response: Response;
  try {
    response = await fetch(`${env.AI_SERVICE_URL}/api/v1/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Service-Key": env.AI_SERVICE_INTERNAL_KEY
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS)
    });
  } catch (err) {
    throw new ApiError(
      503,
      `Local AI service is unreachable (${err instanceof Error ? err.message : "connection error"}). Start ai-service on ${env.AI_SERVICE_URL}.`,
      "AI_SERVICE_UNAVAILABLE"
    );
  }

  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !body) {
    throw new ApiError(
      response.status >= 400 && response.status < 500 ? 400 : 502,
      String(body?.detail ?? `AI service failed with HTTP ${response.status}`),
      "AI_PROCESSING_FAILED"
    );
  }

  return body as unknown as AiAnalyzeResponse;
}
