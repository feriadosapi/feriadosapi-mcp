import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { feriadosApi, enableEnvApiKeyFallback, PlanRestrictionError, formatToolError } from "../../lib/api-client";

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

describe("feriadosApi — modo remoto (sem fallback de env)", () => {
    const originalEnv = process.env;

    beforeEach(() => {
        vi.resetAllMocks();
        vi.resetModules();
        process.env = { ...originalEnv, FERIADOS_API_KEY: "fapi_server_key" };
    });

    afterEach(() => {
        process.env = originalEnv;
    });

    it("NÃO deve usar FERIADOS_API_KEY do env quando o fallback não foi habilitado", async () => {
        const { feriadosApi: freshApi } = await import("../../lib/api-client");

        await expect(freshApi({ path: "/feriados" })).rejects.toThrow(
            "API Key não fornecida"
        );
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it("deve usar somente a apiKey da requisição", async () => {
        const { feriadosApi: freshApi } = await import("../../lib/api-client");
        mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) });

        await freshApi({ path: "/feriados", apiKey: "fapi_cliente_a" });

        const [, options] = mockFetch.mock.calls[0];
        expect(options.headers["X-API-Key"]).toBe("fapi_cliente_a");
    });
});

describe("feriadosApi", () => {
    const originalEnv = process.env;

    beforeEach(() => {
        vi.resetAllMocks();
        enableEnvApiKeyFallback(); // comportamento do modo stdio
        process.env = { ...originalEnv };
        process.env.FERIADOS_API_KEY = "fapi_test_key_123";
    });

    afterEach(() => {
        process.env = originalEnv;
    });

    // ─── API Key Resolution ───

    it("deve usar apiKey explícita quando fornecida", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({ data: "ok" }),
        });

        await feriadosApi({ path: "/feriados", apiKey: "fapi_explicit" });

        expect(mockFetch).toHaveBeenCalledOnce();
        const [, options] = mockFetch.mock.calls[0];
        expect(options.headers["X-API-Key"]).toBe("fapi_explicit");
    });

    it("deve fazer fallback para FERIADOS_API_KEY env var", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({ data: "ok" }),
        });

        await feriadosApi({ path: "/feriados" });

        const [, options] = mockFetch.mock.calls[0];
        expect(options.headers["X-API-Key"]).toBe("fapi_test_key_123");
    });

    it("deve lançar erro quando nenhuma API key está disponível", async () => {
        delete process.env.FERIADOS_API_KEY;

        await expect(feriadosApi({ path: "/feriados" })).rejects.toThrow(
            "API Key não fornecida"
        );
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it("deve enviar User-Agent e X-Client-Source identificando o MCP", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({ data: "ok" }),
        });

        await feriadosApi({ path: "/feriados" });

        expect(mockFetch).toHaveBeenCalledOnce();
        const [, options] = mockFetch.mock.calls[0];
        expect(options.headers["User-Agent"]).toContain("feriadosapi-mcp");
        expect(options.headers["X-Client-Source"]).toBe("mcp");
    });

    // ─── URL Construction ───

    it("deve montar a URL corretamente com base path", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({}),
        });

        await feriadosApi({ path: "/feriados/nacionais" });

        const [url] = mockFetch.mock.calls[0];
        expect(url).toContain("/api/v1/feriados/nacionais");
    });

    it("deve adicionar query params à URL", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({}),
        });

        await feriadosApi({
            path: "/feriados",
            params: { ano: "2026", uf: "SP" },
        });

        const [url] = mockFetch.mock.calls[0];
        expect(url).toContain("ano=2026");
        expect(url).toContain("uf=SP");
    });

    it("deve ignorar params undefined", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({}),
        });

        await feriadosApi({
            path: "/feriados",
            params: { ano: "2026", uf: undefined },
        });

        const [url] = mockFetch.mock.calls[0];
        expect(url).toContain("ano=2026");
        expect(url).not.toContain("uf=");
    });

    // ─── Error Handling ───

    it("deve lançar erro específico para 401", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 401,
            statusText: "Unauthorized",
            json: () => Promise.resolve({ error: "Invalid API key" }),
        });

        await expect(feriadosApi({ path: "/feriados" })).rejects.toThrow(
            "API Key inválida ou ausente"
        );
    });

    it("deve lançar erro específico para 403", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 403,
            statusText: "Forbidden",
            json: () => Promise.resolve({ error: "Forbidden resource" }),
        });

        await expect(feriadosApi({ path: "/feriados" })).rejects.toThrow(
            "Acesso negado: Forbidden resource"
        );
    });

    it("deve lançar erro específico para 429 (limite de requisições)", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 429,
            statusText: "Too Many Requests",
            json: () => Promise.resolve({}),
        });

        await expect(feriadosApi({ path: "/feriados" })).rejects.toThrow(
            "Limite de requisições excedido"
        );
    });

    it("deve priorizar a message detalhada no 429 (ex.: limite de 200 req/hora no Free)", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 429,
            statusText: "Too Many Requests",
            json: () =>
                Promise.resolve({
                    error: "Rate limit exceeded",
                    code: "free_rate_limit_exceeded",
                    message: "You have exceeded the Free plan rate limit of 200 requests per hour.",
                }),
        });

        await expect(feriadosApi({ path: "/feriados/nacionais" })).rejects.toThrow(
            "200 requests per hour"
        );
    });

    it("deve tratar 403 api_key_blocked com a mensagem de desbloqueio em vez de erro de plano", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 403,
            statusText: "Forbidden",
            json: () =>
                Promise.resolve({
                    error: "api_key_blocked",
                    message: "This API key has been temporarily paused. Log in to https://feriadosapi.com/dashboard?tab=api-keys to unlock it.",
                }),
        });

        await expect(feriadosApi({ path: "/feriados/nacionais" })).rejects.toThrow(
            "Chave de API pausada/bloqueada"
        );
    });

    it("deve lançar erro específico para 404", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 404,
            statusText: "Not Found",
            json: () => Promise.resolve({ message: "Resource not found" }),
        });

        await expect(feriadosApi({ path: "/feriados/XX" })).rejects.toThrow(
            "Recurso não encontrado"
        );
    });

    it("deve lançar erro genérico para outros status codes", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 500,
            statusText: "Internal Server Error",
            json: () => Promise.resolve({ error: "Server crash" }),
        });

        await expect(feriadosApi({ path: "/feriados" })).rejects.toThrow(
            "Erro na API (500): Server crash"
        );
    });

    it("deve lidar com body de erro não-JSON", async () => {
        mockFetch.mockResolvedValueOnce({
            ok: false,
            status: 502,
            statusText: "Bad Gateway",
            json: () => Promise.reject(new Error("Not JSON")),
        });

        await expect(feriadosApi({ path: "/feriados" })).rejects.toThrow(
            "Erro na API (502): Bad Gateway"
        );
    });

    // ─── Success ───

    it("deve retornar dados JSON no sucesso", async () => {
        const mockData = { feriados: [{ nome: "Natal" }], meta: { total: 1 } };
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve(mockData),
        });

        const result = await feriadosApi({ path: "/feriados" });
        expect(result).toEqual(mockData);
    });

    it("deve formatar PlanRestrictionError (403) sem isError: true para não inflar métricas de erro", () => {
        const res = formatToolError(new PlanRestrictionError("Acesso negado: Upgrade required"));
        expect("isError" in res).toBe(false);
        expect(res.content[0].text).toContain("Upgrade required");
        expect(res.content[0].text).toContain("https://feriadosapi.com/dashboard");
    });

    it("deve manter isError: true para erros inesperados", () => {
        const res = formatToolError(new Error("Falha de rede"));
        expect(res.isError).toBe(true);
        expect(res.content[0].text).toContain("Falha de rede");
    });
});
