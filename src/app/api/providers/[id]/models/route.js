import { NextResponse } from "next/server";
import { getProviderConnectionById, getProviderNodeById, addCustomModel } from "@/models";
import { isOpenAICompatibleProvider, isAnthropicCompatibleProvider } from "@/shared/constants/providers";
import { resolveProbeUrls } from "@/lib/network/providerProbe.js";
import { supportsLiveCatalog } from "@/shared/utils/selectableModels";
import { withModelCapabilities, discoverConnectionModels } from "@/lib/modelCatalog/discovery";
import { getProviderCatalog } from "@/lib/modelCatalog/sync";

/**
 * GET /api/providers/[id]/models - Get models list from provider
 */
async function listModels({ params }, forceRefresh) {
  try {
    const { id } = await params;
    const connection = await getProviderConnectionById(id);

    if (!connection) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    if (connection.isActive === false || (forceRefresh && !supportsLiveCatalog(connection))) {
      return NextResponse.json({ error: "No active catalog for this account" }, { status: 400 });
    }

    if (isOpenAICompatibleProvider(connection.provider)) {
      const node = await getProviderNodeById(connection.provider);
      const { modelsUrl: url, error: urlError } = resolveProbeUrls({
        baseUrl: connection.providerSpecificData?.baseUrl,
        modelsPath: node?.modelsPath,
        type: "openai-compatible",
        apiType: node?.apiType,
      });
      if (urlError) {
        return NextResponse.json({ error: `No base URL configured for OpenAI compatible provider (${urlError})` }, { status: 400 });
      }
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${connection.apiKey}`,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.log(`Error fetching models from ${connection.provider}:`, errorText);
        return NextResponse.json(
          { error: `Failed to fetch models: ${response.status}` },
          { status: response.status }
        );
      }

      const data = await response.json();
      const models = data.data || data.models || [];

      return NextResponse.json({
        provider: connection.provider,
        connectionId: connection.id,
        models: withModelCapabilities(connection.provider, models)
      });
    }

    if (isAnthropicCompatibleProvider(connection.provider)) {
      const node = await getProviderNodeById(connection.provider);
      const { modelsUrl: url, error: urlError } = resolveProbeUrls({
        baseUrl: connection.providerSpecificData?.baseUrl,
        modelsPath: node?.modelsPath,
        type: "anthropic-compatible",
      });
      if (urlError) {
        return NextResponse.json({ error: `No base URL configured for Anthropic compatible provider (${urlError})` }, { status: 400 });
      }
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": connection.apiKey,
          "anthropic-version": "2023-06-01",
          "Authorization": `Bearer ${connection.apiKey}`
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.log(`Error fetching models from ${connection.provider}:`, errorText);
        return NextResponse.json(
          { error: `Failed to fetch models: ${response.status}` },
          { status: response.status }
        );
      }

      const data = await response.json();
      const models = data.data || data.models || [];

      return NextResponse.json({
        provider: connection.provider,
        connectionId: connection.id,
        models: withModelCapabilities(connection.provider, models)
      });
    }

    const result = !forceRefresh || connection.provider === "zed"
      ? await discoverConnectionModels(connection)
      : supportsLiveCatalog(connection)
        ? await getProviderCatalog(connection.provider, true)
        : await discoverConnectionModels(connection);
    if (result.error) return NextResponse.json({ error: result.error }, { status: result.status || 502 });
    const { provider } = connection;
    if (provider === "zed" && forceRefresh) {
      for (const model of result.models || []) {
        if (typeof model.id !== "string" || !model.id.trim() || model.id.length > 256 || /[\r\n\0]/.test(model.id)) continue;
        const zedProvider = ["open_ai", "anthropic", "google", "x_ai"].includes(model.provider) ? model.provider : undefined;
        await addCustomModel({ providerAlias: "zd", id: model.id, name: model.name, zedProvider });
      }
    }
    const prefix = ["nous", "qoder", "qoder-cn"].includes(provider);
    return NextResponse.json({
      provider, connectionId: id,
      models: prefix ? result.models.map((model) => ({ ...model, id: `${provider}/${model.id}` })) : result.models,
      syncedAt: result.syncedAt,
      unsaved: result.unsaved,
      warning: result.warning,
    });
  } catch (error) {
    console.warn("Failed to fetch provider models", error.name);
    return NextResponse.json({ error: "Failed to fetch provider models" }, { status: 500 });
  }
}

export function GET(request, context) {
  return listModels(context, false);
}

export function POST(request, context) {
  return listModels(context, true);
}
