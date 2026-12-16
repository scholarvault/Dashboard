// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- The Mistral SDK exposes polymorphic message and provider error payloads. */

import { Mistral } from '../../shim/mistral';

// Lazily initialize to avoid crashing if env is missing at build time
let _mistralClient: Mistral | null = null;

function getMistralClient(): Mistral {
  if (!_mistralClient) {
    const apiKey = process.env.MISTRAL_API_KEY;
    if (!apiKey) {
      throw new Error("Missing MISTRAL_API_KEY in environment variables");
    }
    _mistralClient = new Mistral({ apiKey });
  }
  return _mistralClient;
}

/**
 * Extracts high-fidelity text from documents (PDFs) or images using Mistral's Document AI (OCR).
 * 
 * @param buffer Raw file buffer
 * @param mimeType Mime type (e.g., 'application/pdf', 'image/png')
 * @returns Cleaned Markdown extracted from the document
 */
export async function extractDocumentTextMistral(buffer: Buffer, mimeType: string): Promise<string> {
  const client = getMistralClient();
  
  // Convert buffer to Data URL syntax required by Mistral SDK
  const base64Data = buffer.toString('base64');
  const dataUrl = `data:${mimeType};base64,${base64Data}`;

  console.log(`[Mistral OCR] Initiating digitization for ${mimeType} (${Math.round(buffer.length/1024)} KB)...`);
  
  try {
    const response = await client.ocr.process({
      model: "mistral-ocr-latest",
      document: {
        type: "document_url",
        documentUrl: dataUrl
      }
    });

    console.log(`[Mistral OCR] Job completed successfully. Returned ${response.pages?.length || 0} pages.`);
    
    // Mistral OCR returns an array of pages. Join all markdown contents into one string.
    const markdownChunks = response.pages?.map(page => page.markdown) || [];
    return markdownChunks.join('\n\n---\n\n');

  } catch (error: any) {
    console.error("[Mistral OCR] Critical API error:", error?.message || error);
    throw new Error(`Mistral OCR failed: ${error?.message || String(error)}`);
  }
}

/**
 * Fallback LLM helper if structured deterministic regex fails.
 * Uses Mistral's fast/cheap Small model.
 */
export async function mistralChatCompletion(
  messages: { role: string; content: string }[],
  retries = 1
): Promise<{ content?: string }> {
  const client = getMistralClient();
  try {
    const chatResponse = await client.chat.complete({
      model: process.env.MISTRAL_CHAT_MODEL || "mistral-small-latest",
      messages: messages as any[],
    });

    // Safely extract the content string
    const choice = chatResponse.choices?.[0];
    const content = choice?.message?.content;

    return {
      content: typeof content === "string" ? content : undefined,
    };
  } catch (error: any) {
    const status = Number(error?.statusCode || error?.status || 0);
    const message = String(error?.message || error || "");

    if ((status === 429 || /rate limit/i.test(message)) && retries > 0) {
      console.warn("[Mistral LLM] Rate limited (429), retrying in 2 seconds...");
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return mistralChatCompletion(messages, retries - 1);
    }

    console.error("[Mistral LLM] Chat completion error:", error?.message || error);
    if (status === 403 || /tier_not_allowed|not allowed for your tier/i.test(message)) {
      throw new Error("Mistral AI is unavailable for the configured account tier.");
    }
    throw new Error(`Mistral LLM failed: ${error?.message || String(error)}`);
  }
}
