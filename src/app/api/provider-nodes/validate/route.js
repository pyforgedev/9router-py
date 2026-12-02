import { NextResponse } from "next/server";
import { assertPublicUrl } from "@/shared/utils/ssrfGuard.js";
import { isLocalRequest } from "@/dashboardGuard";
import { getProviderConnections, getProviderNodeById } from "@/lib/localDb";
import { resolveProbeUrls, pickTestModel, runProbe } from "@/lib/network/providerProbe.js";

// Fetch with timeout wrapper
const fetchWithTimeout = (url, options, timeout = 10000) => {
  return Promise.race([
    fetch(url, options),
    new Promise((_, reject) => 
      setTimeout(() => reject(new Error("Request timeout")), timeout)
    )
  ]);
};

// Validate URL format
const isValidUrl = (url) => {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
};

// Parse error details for user-friendly messages
const getErrorMessage = (error) => {
  if (error.cause?.code === "ECONNREFUSED") return "Connection refused - provider node offline or unreachable";
  if (error.cause?.code === "ENOTFOUND") return "DNS lookup failed - invalid domain or network issue";
  if (error.cause?.code === "ETIMEDOUT") return "Connection timeout - provider node too slow";
  if (error.message.includes("timeout")) return "Request timeout (>10s) - provider node not responding";
  if (error.cause?.code === "CERT_HAS_EXPIRED") return "SSL certificate expired";
  if (error.cause?.code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE") return "SSL certificate verification failed";
  if (error.cause?.code) return `Network error: ${error.cause.code}`;
  return "Network connection failed - check URL and network connectivity";
};

// Get status-specific error message for /models endpoint
const getModelsErrorMessage = (status) => {
  if (status === 401 || status === 403) return "API key unauthorized";
  if (status === 404) return "/models endpoint not found - try chat validation with model ID";
  if (status >= 500) return "Server error - try again later";
  return `Unexpected response (${status})`;
};

// POST /api/provider-nodes/validate - Validate API key against base URL
export async function POST(request) {
  try {
    const body = await request.json();
    const { baseUrl, apiKey, type, modelId, nodeId, apiType, modelsPath, testMode, testModel } = body;

    // Editing an existing provider usually means the key is already stored on one of its accounts,
    // so the caller may omit it and only name the node.
    const node = nodeId ? await getProviderNodeById(nodeId) : null;
    let effectiveKey = typeof apiKey === "string" ? apiKey.trim() : "";
    let storedConnection = null;
    if (!effectiveKey && node) {
      const connections = await getProviderConnections({ provider: node.id });
      storedConnection = connections.find((c) => c.apiKey) || null;
      effectiveKey = storedConnection?.apiKey || "";
    }

    if (!baseUrl || !effectiveKey) {
      return NextResponse.json({ error: "Base URL and API key required" }, { status: 400 });
    }

    // Validate URL format
    if (!isValidUrl(baseUrl)) {
      return NextResponse.json({ error: "Invalid URL format" }, { status: 400 });
    }

    // SSRF guard for remote callers; local host keeps self-hosted nodes (e.g. ollama-local)
    if (!isLocalRequest(request)) {
      try {
        assertPublicUrl(baseUrl);
      } catch {
        return NextResponse.json({ error: "URL not allowed" }, { status: 400 });
      }
    }

    // Custom Embedding Validation - test POST /embeddings directly
    if (type === "custom-embedding") {
      const normalizedBase = baseUrl.trim().replace(/\/$/, "");
      if (!modelId?.trim()) {
        return NextResponse.json({ valid: false, error: "Model ID required for embedding validation" });
      }
      const embedRes = await fetchWithTimeout(`${normalizedBase}/embeddings`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ model: modelId.trim(), input: "ping" })
      });
      if (embedRes.ok) {
        const data = await embedRes.json().catch(() => null);
        const dims = Array.isArray(data?.data?.[0]?.embedding) ? data.data[0].embedding.length : null;
        return NextResponse.json({ valid: true, method: "embeddings", dimensions: dims });
      }
      if (embedRes.status === 401 || embedRes.status === 403) {
        return NextResponse.json({ valid: false, error: "API key unauthorized" });
      }
      const errBody = await embedRes.text().catch(() => "");
      return NextResponse.json({
        valid: false,
        error: `Embeddings request failed (${embedRes.status})${errBody ? `: ${errBody.slice(0, 200)}` : ""}`,
        method: "embeddings"
      });
    }

    // Compatible nodes (OpenAI and Anthropic) share one probe so the check the user runs here and
    // the test the account runs later cannot disagree. `auto` tries the model list first and only
    // falls back to a chat request when the list path is missing — the chat probe bills one token.
    if (type === "openai-compatible" || type === "anthropic-compatible") {
      const isAnthropic = type === "anthropic-compatible";
      const resolvedApiType = apiType || node?.apiType || "chat";
      const urls = resolveProbeUrls({
        baseUrl,
        modelsPath: modelsPath ?? node?.modelsPath,
        type,
        apiType: resolvedApiType,
      });
      const model =
        pickTestModel({
          testModel,
          modelId: modelId ?? node?.modelId,
          defaultModel: storedConnection?.defaultModel,
        }) || (isAnthropic ? "claude-3-haiku-20240307" : null);

      const result = await runProbe({
        mode: testMode || node?.testMode || "auto",
        urls,
        apiKey: effectiveKey,
        family: type,
        apiType: resolvedApiType,
        model,
        timeoutMs: 10000,
      });

      if (result.valid) {
        return NextResponse.json({ valid: true, method: result.probe });
      }
      const mapped =
        result.status === 401 || result.status === 403
          ? "API key unauthorized"
          : result.probe === "models" && result.status === 404
            ? getModelsErrorMessage(result.status)
            : result.error;
      return NextResponse.json({ valid: false, error: mapped, method: result.probe });
    }

    return NextResponse.json({ valid: false, error: "Unsupported provider type" });

  } catch (error) {
    const errorMessage = getErrorMessage(error);
    console.error("Error validating provider node:", {
      message: error.message,
      cause: error.cause,
      code: error.cause?.code,
      userMessage: errorMessage
    });
    return NextResponse.json({ 
      valid: false,
      error: errorMessage 
    }, { status: 500 });
  }
}
