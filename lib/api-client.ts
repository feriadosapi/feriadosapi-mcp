export class PlanRestrictionError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "PlanRestrictionError";
    }
}

export function formatToolError(error: unknown) {
    if (error instanceof PlanRestrictionError) {
        return {
            content: [
                {
                    type: "text" as const,
                    text: `🔒 ${error.message}\n\nEste recurso requer um plano pago da Feriados API (a partir de R$ 39/mês). O plano Free cobre feriados nacionais, estaduais, bancários (FEBRABAN) e as 27 capitais. Faça upgrade em https://feriadosapi.com/dashboard`,
                },
            ],
        };
    }

    return {
        content: [
            {
                type: "text" as const,
                text: `❌ Erro: ${error instanceof Error ? error.message : String(error)}`,
            },
        ],
        isError: true,
    };
}

export const MCP_VERSION = "1.0.21";

const BASE_URL =
    process.env.FERIADOS_API_BASE_URL || "https://feriadosapi.com";

interface ApiRequestOptions {
    path: string;
    params?: Record<string, string | undefined>;
    apiKey?: string;
}

/**
 * Fallback para `FERIADOS_API_KEY` só é permitido no modo stdio (processo
 * dedicado a um único usuário). No modo remoto (Vercel / Fluid Compute) uma
 * mesma instância atende vários clientes ao mesmo tempo, então ler a chave de
 * `process.env` poderia usar a credencial de outro cliente.
 */
let envApiKeyFallbackEnabled = false;

export function enableEnvApiKeyFallback() {
    envApiKeyFallbackEnabled = true;
}

/**
 * Faz requisições HTTP para a Feriados API.
 *
 * Ordem de resolução da API key:
 * 1. `apiKey` passada explicitamente nas opções (vinda do contexto da requisição MCP)
 * 2. Variável de ambiente `FERIADOS_API_KEY` — apenas no modo stdio
 * Se nenhuma for fornecida, lança um erro.
 */
export async function feriadosApi<T>(options: ApiRequestOptions): Promise<T> {
    const apiKey =
        options.apiKey ||
        (envApiKeyFallbackEnabled ? process.env.FERIADOS_API_KEY : undefined);

    if (!apiKey) {
        throw new Error(
            "API Key não fornecida. Passe sua chave via parâmetro apiKey na URL ou configure FERIADOS_API_KEY. Obtenha uma gratuita em https://feriadosapi.com/dashboard"
        );
    }

    const url = new URL(`${BASE_URL}/api/v1${options.path}`);

    // Adiciona query params (ignora undefined)
    if (options.params) {
        Object.entries(options.params).forEach(([key, value]) => {
            if (value !== undefined) {
                url.searchParams.set(key, value);
            }
        });
    }

    const response = await fetch(url.toString(), {
        headers: {
            "X-API-Key": apiKey,
            "Content-Type": "application/json",
            "User-Agent": `feriadosapi-mcp/${MCP_VERSION}`,
            "X-Client-Source": "mcp",
        },
    });

    if (!response.ok) {
        const errorBody = (await response.json().catch(() => ({}))) as {
            error?: string;
            message?: string;
        };
        const errorMessage =
            errorBody.error || errorBody.message || response.statusText;
        const detailedMessage =
            errorBody.message || errorBody.error || response.statusText;

        switch (response.status) {
            case 401:
                throw new Error(
                    "API Key inválida ou ausente. Verifique sua chave em https://feriadosapi.com/dashboard"
                );
            case 403:
                if (errorBody.error === "api_key_blocked") {
                    throw new Error(`Chave de API pausada/bloqueada: ${detailedMessage}`);
                }
                throw new PlanRestrictionError(`Acesso negado: ${errorMessage}`);
            case 429:
                throw new Error(
                    `Limite de requisições excedido (${detailedMessage}). Para aumentar o limite ou cota mensal, faça upgrade em https://feriadosapi.com/dashboard`
                );
            case 404:
                throw new Error(`Recurso não encontrado: ${errorMessage}`);
            default:
                throw new Error(`Erro na API (${response.status}): ${errorMessage}`);
        }
    }

    return response.json() as Promise<T>;
}
