// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { mistralChatCompletion } from "./mistral";

/**
 * Sarvam AI Feature Flag
 * Enabled when SARVAM_API_KEY environment variable is present.
 */
export const getIsSarvamEnabled = () => Boolean(process.env.SARVAM_API_KEY);
export const IS_SARVAM_ENABLED = Boolean(process.env.SARVAM_API_KEY);

/**
 * Translates text using Sarvam AI's Translation API.
 * Supports translation between English and 22+ Indian languages.
 * If SARVAM_API_KEY is missing or API call fails, falls back gracefully to original text.
 */
export async function translateText(
  text: string,
  targetLanguage: string = "en-IN",
  sourceLanguage: string = "auto"
): Promise<string> {
  if (!text || !text.trim()) {
    return "";
  }

  if (!Boolean(process.env.SARVAM_API_KEY)) {
    console.log("[Sarvam Translate] API key not configured. Returning original text.");
    return text;
  }

  try {
    const apiKey = process.env.SARVAM_API_KEY;
    const response = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        input: text.slice(0, 2000), // Max ~2000 chars per API spec
        source_language_code: sourceLanguage,
        target_language_code: targetLanguage,
        mode: "formal",
        model: "mayura:v1",
        enable_preprocessing: true,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      console.warn(`[Sarvam Translate] HTTP error ${response.status}`);
      return text;
    }

    const data = await response.json();
    return data.translated_text || data.translation || text;
  } catch (error) {
    console.warn("[Sarvam Translate] Execution error, falling back to original text:", error);
    return text;
  }
}

/**
 * Extracts high-fidelity text/markdown from document buffers or base64 strings
 * using Sarvam AI Vision (sarvam-vision) / Document Intelligence API (POST /doc-ai/v1/job/digitise).
 * Full-document OCR that preserves reading order, tables, columns, and layout.
 * Falls back gracefully to empty string on failure or missing API key.
 */
export async function extractDocumentText(
  fileBufferOrBase64: Buffer | string,
  mimeType: string = "application/pdf"
): Promise<string> {
  if (!Boolean(process.env.SARVAM_API_KEY)) {
    console.log("[Sarvam Vision] API key not configured. Skipping Sarvam OCR.");
    return "";
  }

  try {
    const buffer = Buffer.isBuffer(fileBufferOrBase64)
      ? fileBufferOrBase64
      : Buffer.from(fileBufferOrBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) return "";

    const apiKey = process.env.SARVAM_API_KEY!;
    const headers = { "api-subscription-key": apiKey };
    const form = new FormData();
    const filename = mimeType.includes("pdf") ? "resume.pdf" : "document.png";
    form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);
    form.append("language", "en-IN");
    form.append("output_format", "md");
    form.append("content_type", "printed");

    const signal = AbortSignal.timeout(30000);
    const response = await fetch("https://api.sarvam.ai/doc-ai/v1/job/digitise", {
      method: "POST",
      headers,
      body: form,
      signal,
    });

    if (!response.ok) {
      const err = await response.text().catch(() => "");
      console.warn(`[Sarvam Vision Digitise] HTTP ${response.status}:`, err);
      return "";
    }

    const job = await response.json();
    if (!job.job_id) return "";

    // Poll status until complete or terminal state (up to 15 attempts x 1s)
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const statusResponse = await fetch(
        `https://api.sarvam.ai/doc-ai/v1/job/${encodeURIComponent(job.job_id)}/status`,
        { headers, signal }
      );
      if (!statusResponse.ok) continue;

      const status = await statusResponse.json();
      if (["failed", "rejected"].includes(status.status)) {
        console.warn(`[Sarvam Vision Digitise] Job ${job.job_id} failed with status:`, status.status);
        return "";
      }

      if (["completed", "partially_completed"].includes(status.status)) {
        // Attempt 1: Fetch download-url
        try {
          const downloadUrlRes = await fetch(
            `https://api.sarvam.ai/doc-ai/v1/job/${encodeURIComponent(job.job_id)}/download-url`,
            { headers, signal }
          );
          if (downloadUrlRes.ok) {
            const dlData = await downloadUrlRes.json();
            const url = dlData.download_url || dlData.url;
            if (url) {
              const fileRes = await fetch(url, { signal });
              if (fileRes.ok) {
                const text = await fileRes.text();
                if (text && text.trim()) return text.slice(0, 100000);
              }
            }
          }
        } catch (dlErr) {
          console.warn("[Sarvam Vision Digitise] download-url fetch failed, checking results endpoint:", dlErr);
        }

        // Attempt 2: Fallback to /results?format=json or raw results
        try {
          const resultsRes = await fetch(
            `https://api.sarvam.ai/doc-ai/v1/job/${encodeURIComponent(job.job_id)}/results?format=json`,
            { headers, signal }
          );
          if (resultsRes.ok) {
            const resData = await resultsRes.json();
            const text =
              typeof resData.result === "string"
                ? resData.result
                : resData.result?.text || resData.result?.markdown || "";
            if (text && text.trim()) return text.slice(0, 100000);
          }
        } catch {
          // ignore
        }
        return "";
      }
    }
    return "";
  } catch (err) {
    console.warn("[Sarvam Vision] Extraction error, falling back:", err);
    return "";
  }
}

/**
 * Sarvam AI Chat Completion
 * Intelligently routes through Sarvam AI's models (sarvam-105b-conversations for fast real-time
 * structured JSON, sarvam-105b for deep reasoning), falling back gracefully to Mistral.
 */
export async function sarvamChatCompletion(
  messages: { role: string; content: string }[],
  options?: any
): Promise<{ content?: string }> {
  if (Boolean(process.env.SARVAM_API_KEY)) {
    const apiKey = process.env.SARVAM_API_KEY!;
    const requestedModel = options?.model || "deepseekv4.1-flash";

    // 1. Try v2 endpoint for open-weight models (deepseekv4.1-flash, glm5.3, gemma4)
    const isV2Model =
      requestedModel.startsWith("deepseek") ||
      requestedModel.startsWith("glm") ||
      requestedModel.startsWith("gemma");

    if (isV2Model) {
      try {
        const v2Res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
          method: "POST",
          headers: {
            "api-subscription-key": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: requestedModel,
            messages,
            max_tokens: options?.max_tokens || 4000,
            temperature: options?.temperature ?? 0.2,
          }),
        });
        if (v2Res.ok) {
          const v2Data = await v2Res.json();
          const content = v2Data?.choices?.[0]?.message?.content;
          if (content) return { content };
        } else {
          console.warn(`[Sarvam V2] ${requestedModel} HTTP ${v2Res.status}. Falling back to v1.`);
        }
      } catch (v2Err) {
        console.warn("[Sarvam V2] Failed, falling back to v1:", v2Err);
      }
    }

    // 2. Primary /v1/chat/completions fallback (sarvam-105b-conversations)
    try {
      const v1Model = isV2Model ? "sarvam-105b-conversations" : requestedModel;
      const bodyPayload: any = {
        model: v1Model,
        messages,
        max_tokens: options?.max_tokens || 4000,
        temperature: options?.temperature ?? 0.2,
      };

      // For flagship sarvam-105b, always pin reasoning_effort. Left unset, Sarvam applies
      // its default reasoning budget, which consumed ~3800 of a 4000-token max_tokens and
      // truncated the JSON mid-string. "low" plus a larger budget keeps the reply complete.
      if (v1Model === "sarvam-105b") {
        bodyPayload.reasoning_effort = options?.reasoning_effort ?? "low";
        bodyPayload.max_tokens = Math.max(options?.max_tokens || 0, 8000);
      }

      const response = await fetch("https://api.sarvam.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "api-subscription-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyPayload),
      });

      if (response.ok) {
        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) return { content };
      } else {
        const errorText = await response.text().catch(() => "");
        console.warn(`[Sarvam Chat] HTTP ${response.status}:`, errorText);
      }
    } catch (e) {
      console.warn("[Sarvam Chat] Call failed, falling back to Mistral:", e);
    }
  }

  return mistralChatCompletion(messages);
}
