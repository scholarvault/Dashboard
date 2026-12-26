// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import crypto from "crypto";

export interface OmniwareOrderParams {
  order_id: string;
  amount: number | string; // e.g. 4999.00
  currency?: string; // "INR"
  description: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  country?: string; // "IND" or "India"
  zip_code: string;
  address_line_1?: string;
  address_line_2?: string;
  state?: string;
  return_url: string;
  return_url_failure?: string;
  return_url_cancel?: string;
  payment_options?: string; // "upi,nb,cc,dp"
  payment_page_display_text?: string;
  expiry_in_minutes?: number | string; // 15 to 10080
  enable_auto_refund?: "y" | "n";
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
}

export function getOmniwareConfig() {
  const envVal = (process.env.FEDERAL_OMNIWARE_ENVIRONMENT || "live").toLowerCase().trim();
  const isLive = envVal === "live" || envVal === "production";
  const defaultDomain = "pgbiz.omniware.in";

  const merchantId = process.env.FEDERAL_OMNIWARE_MERCHANT_ID?.trim();
  const apiKey = process.env.FEDERAL_OMNIWARE_API_KEY?.trim();
  const salt = process.env.FEDERAL_OMNIWARE_SALT?.trim();

  if (!merchantId || !apiKey || !salt) {
    throw new Error(
      "Missing required Federal Bank Omniware gateway credentials. " +
      "Ensure FEDERAL_OMNIWARE_MERCHANT_ID, FEDERAL_OMNIWARE_API_KEY, and FEDERAL_OMNIWARE_SALT environment variables are configured."
    );
  }

  return {
    merchantId,
    apiKey,
    salt,
    environment: isLive ? "LIVE" : "TEST",
    paymentRequestUrl: process.env.FEDERAL_OMNIWARE_PAYMENT_URL || `https://${defaultDomain}/v2/paymentrequest`,
    getPaymentRequestUrl: process.env.FEDERAL_OMNIWARE_GET_PAYMENT_URL || `https://${defaultDomain}/v2/getpaymentrequesturl`,
    statusUrl: process.env.FEDERAL_OMNIWARE_STATUS_URL || `https://${defaultDomain}/v2/paymentstatus`,
    refundUrl: process.env.FEDERAL_OMNIWARE_REFUND_URL || `https://${defaultDomain}/v2/refundrequest`,
    refundStatusUrl: process.env.FEDERAL_OMNIWARE_REFUND_STATUS_URL || `https://${defaultDomain}/v2/refundstatus`,
  };
}

/**
 * Calculates SHA-512 checksum according to Omniware API Specification (Appendix 2, Section 15.1)
 * Algorithm:
 * 1. hash_data = salt
 * 2. Sort all parameter keys alphabetically (ksort)
 * 3. For each non-empty parameter (trimmed value length > 0), append `|` + trimmed value
 * 4. Return uppercase SHA-512 hex string
 */
export function calculateOmniwareHash(params: Record<string, any>, salt: string): string {
  const sortedKeys = Object.keys(params).sort();
  let hashData = salt;

  for (const key of sortedKeys) {
    if (key === "hash" || key === "checksum") continue;
    const rawVal = params[key];
    if (rawVal !== undefined && rawVal !== null) {
      const trimmed = String(rawVal).trim();
      if (trimmed.length > 0) {
        hashData += `|${trimmed}`;
      }
    }
  }

  return crypto.createHash("sha512").update(hashData).digest("hex").toUpperCase();
}

/**
 * Verifies form-urlencoded response hash according to Omniware API Specification (Appendix 2, Section 15.2.1.1)
 */
export function verifyOmniwareResponseHash(response: Record<string, any>, salt: string): boolean {
  const incomingHash = response.hash;
  if (!incomingHash) return false;

  const payloadWithoutHash = { ...response };
  delete payloadWithoutHash.hash;

  const expectedHash = calculateOmniwareHash(payloadWithoutHash, salt);
  return incomingHash.trim().toUpperCase() === expectedHash.toUpperCase();
}

/**
 * Verifies JSON response hash according to Omniware API Specification (Appendix 2, Section 15.2.1.2)
 * Formula: SHA512(salt + json_encoded_response_without_hash) in uppercase
 */
export function verifyOmniwareJsonResponseHash(responseObj: Record<string, any>, salt: string): boolean {
  const incomingHash = responseObj.hash;
  if (!incomingHash) return true; // As noted in guide: if null, hash check not required

  const clone = { ...responseObj };
  delete clone.hash;

  const jsonString = JSON.stringify(clone);
  const calculated = crypto.createHash("sha512").update(salt + jsonString).digest("hex").toUpperCase();
  return incomingHash.trim().toUpperCase() === calculated;
}

/**
 * Requests a hosted payment URL from Omniware via the Two-Step API (/v2/getpaymentrequesturl)
 */
export async function requestOmniwarePaymentUrl(
  params: OmniwareOrderParams
): Promise<{ success: boolean; url?: string; uuid?: string; error?: string }> {
  const config = getOmniwareConfig();

  const formattedAmount = Number(params.amount).toFixed(2);

  const requestPayload: Record<string, string> = {
    api_key: config.apiKey,
    order_id: String(params.order_id).substring(0, 30),
    mode: config.environment,
    amount: formattedAmount,
    currency: (params.currency || "INR").toUpperCase(),
    description: String(params.description || "Conference Registration").substring(0, 255),
    name: String(params.name || "Delegate").substring(0, 255),
    email: String(params.email || "").substring(0, 255),
    phone: String(params.phone || "").replace(/[^0-9]/g, "").substring(0, 30) || "9999999999",
    city: String(params.city || "Chennai").substring(0, 255),
    country: String(params.country || "IND").substring(0, 100),
    zip_code: String(params.zip_code || "600001").substring(0, 20),
    return_url: params.return_url,
    payment_options: params.payment_options || "upi,nb,cc,dp", // UPI as top/first tab
    payment_page_display_text: params.payment_page_display_text || "Research Integrity & Responsible AI Summit 2026",
    expiry_in_minutes: String(params.expiry_in_minutes || 30),
    enable_auto_refund: params.enable_auto_refund || "y",
  };

  if (params.address_line_1) requestPayload.address_line_1 = params.address_line_1.substring(0, 255);
  if (params.address_line_2) requestPayload.address_line_2 = params.address_line_2.substring(0, 255);
  if (params.state) requestPayload.state = params.state.substring(0, 255);
  if (params.return_url_failure) requestPayload.return_url_failure = params.return_url_failure;
  if (params.return_url_cancel) requestPayload.return_url_cancel = params.return_url_cancel;
  if (params.udf1) requestPayload.udf1 = params.udf1.substring(0, 255);
  if (params.udf2) requestPayload.udf2 = params.udf2.substring(0, 255);
  if (params.udf3) requestPayload.udf3 = params.udf3.substring(0, 255);
  if (params.udf4) requestPayload.udf4 = params.udf4.substring(0, 255);
  if (params.udf5) requestPayload.udf5 = params.udf5.substring(0, 255);

  // Compute official SHA-512 hash
  requestPayload.hash = calculateOmniwareHash(requestPayload, config.salt);

  try {
    const bodyForm = new URLSearchParams();
    for (const [k, v] of Object.entries(requestPayload)) {
      bodyForm.append(k, v);
    }

    const response = await fetch(config.getPaymentRequestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: bodyForm.toString(),
    });

    const json = await response.json().catch(() => null);

    if (!json?.data?.url && String(params.order_id).startsWith("SVCONF_")) {
      const code = String(json?.error?.code ?? "");
      console.warn(JSON.stringify({ at: "conference.federal_provider", status: response.status,
        format: response.headers.get("content-type")?.includes("json") ? "json" : response.headers.get("content-type")?.includes("html") ? "html" : "other",
        providerCode: /^[0-9]{1,8}$/.test(code) ? code : undefined }));
    }
    if (json?.data?.url) {
      return {
        success: true,
        url: json.data.url,
        uuid: json.data.uuid,
      };
    }

    if (json?.error?.message) {
      return {
        success: false,
        error: `${json.error.code ? `[${json.error.code}] ` : ""}${json.error.message}`,
      };
    }

    return {
      success: false,
      error: response.statusText || "Gateway initialization failed",
    };
  } catch (err: any) {
    if (String(params.order_id).startsWith("SVCONF_"))
      console.warn(JSON.stringify({ at: "conference.federal_provider", status: "network_error" }));
    return {
      success: false,
      error: err.message || "Network error connecting to Omniware gateway",
    };
  }
}

/**
 * Requests a direct UPI Intent URL from Omniware via the Intent API (/v2/getpaymentrequestintenturl) - Section 5
 */
export async function requestOmniwareIntentUrl(
  params: OmniwareOrderParams
): Promise<{
  success: boolean;
  upi_intent_url?: string;
  qr_code?: string | null;
  payment_request_id?: number | string;
  order_id?: string;
  error?: string;
}> {
  const config = getOmniwareConfig();
  const formattedAmount = Number(params.amount).toFixed(2);
  const defaultDomain = "pgbiz.omniware.in";
  const intentEndpoint = `https://${defaultDomain}/v2/getpaymentrequestintenturl`;

  const requestPayload: Record<string, string> = {
    api_key: config.apiKey,
    order_id: String(params.order_id).substring(0, 30),
    mode: config.environment,
    amount: formattedAmount,
    currency: (params.currency || "INR").toUpperCase(),
    description: String(params.description || "Conference Registration").substring(0, 255),
    name: String(params.name || "Delegate").substring(0, 255),
    email: String(params.email || "").substring(0, 255),
    phone: String(params.phone || "").replace(/[^0-9]/g, "").substring(0, 30) || "9999999999",
    city: String(params.city || "Chennai").substring(0, 255),
    country: String(params.country || "IND").substring(0, 100),
    zip_code: String(params.zip_code || "600001").substring(0, 20),
    return_url: params.return_url,
    payment_options: "upi,nb,cc,dp",
    payment_page_display_text: params.payment_page_display_text || "Research Integrity & Responsible AI Summit 2026",
    expiry_in_minutes: String(params.expiry_in_minutes || 30),
    enable_auto_refund: params.enable_auto_refund || "y",
  };

  requestPayload.hash = calculateOmniwareHash(requestPayload, config.salt);

  try {
    const bodyForm = new URLSearchParams();
    for (const [k, v] of Object.entries(requestPayload)) {
      bodyForm.append(k, v);
    }

    const response = await fetch(intentEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: bodyForm.toString(),
    });

    const json = await response.json().catch(() => null);

    if (json?.data?.upi_intent_url) {
      return {
        success: true,
        upi_intent_url: json.data.upi_intent_url,
        qr_code: json.data.qr_code,
        payment_request_id: json.data.payment_request_id,
        order_id: json.data.order_id,
      };
    }

    return {
      success: false,
      error: json?.error?.message || response.statusText || "Intent URL generation failed",
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Network error requesting Omniware intent URL",
    };
  }
}

/**
 * Checks transaction status via Payment Status API (/v2/paymentstatus) - Section 6
 * Note: Merchant server IP must be whitelisted by Omniware.
 */
export async function checkOmniwarePaymentStatus(params: {
  order_id?: string;
  transaction_id?: string;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  const config = getOmniwareConfig();

  const payload: Record<string, string> = {
    api_key: config.apiKey,
  };

  if (params.order_id) payload.order_id = params.order_id;
  if (params.transaction_id) payload.transaction_id = params.transaction_id;

  payload.hash = calculateOmniwareHash(payload, config.salt);

  try {
    const bodyForm = new URLSearchParams();
    for (const [k, v] of Object.entries(payload)) {
      bodyForm.append(k, v);
    }

    const response = await fetch(config.statusUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: bodyForm.toString(),
    });

    const json = await response.json().catch(() => null);

    if (json?.data) {
      return { success: true, data: json.data };
    }

    return {
      success: false,
      error: json?.error?.message || response.statusText || "Payment status check failed",
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Network error querying Omniware payment status",
    };
  }
}

/**
 * Programmatically requests a refund via Refund Request API (/v2/refundrequest) - Section 7.1
 */
export async function requestOmniwareRefund(params: {
  transaction_id: string;
  amount: number | string;
  description: string;
  merchant_refund_id?: string;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  const config = getOmniwareConfig();

  const payload: Record<string, string> = {
    api_key: config.apiKey,
    transaction_id: params.transaction_id,
    amount: Number(params.amount).toFixed(2),
    description: params.description.substring(0, 500),
  };

  if (params.merchant_refund_id) {
    payload.merchant_refund_id = params.merchant_refund_id.substring(0, 30);
  }

  payload.hash = calculateOmniwareHash(payload, config.salt);

  try {
    const bodyForm = new URLSearchParams();
    for (const [k, v] of Object.entries(payload)) {
      bodyForm.append(k, v);
    }

    const response = await fetch(config.refundUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: bodyForm.toString(),
    });

    const json = await response.json().catch(() => null);

    if (json?.data) {
      return { success: true, data: json.data };
    }

    return {
      success: false,
      error: json?.error?.message || response.statusText || "Refund request failed",
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Network error processing refund with Omniware",
    };
  }
}
