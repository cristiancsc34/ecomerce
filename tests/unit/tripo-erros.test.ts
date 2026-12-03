import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { processJob, tripoEngine, tripoFailureMessage } from "../../scripts/ai-pipeline.mjs";

/**
 * Erros e tempo do Tripo (issue #30, itens 4 e 5): mensagem clara em português no painel, sem travar o cadastro.
 * O Tripo é sempre simulado: nenhuma chamada real.
 */

type Reply = { status?: number; body?: unknown } | Error;
const ok = (data: unknown) => ({ status: 200, body: { code: 0, data } });

function fakeTripo(replies: Record<string, Reply[]>) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input);
    const key = Object.keys(replies).find((k) => url.includes(k));
    calls.push(key ?? url);
    const queue = key ? replies[key] : [];
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    if (!next) throw new Error(`sem resposta para ${url}`);
    if (next instanceof Error) throw next;
    if (key === "modelo-final.glb") return new Response(new Uint8Array([1, 2, 3]), { status: next.status ?? 200 });
    return new Response(JSON.stringify(next.body ?? null), { status: next.status ?? 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

function foto() {
  const dir = mkdtempSync(path.join(tmpdir(), "tripo-teste-"));
  const file = path.join(dir, "foto.png");
  writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return { dir, file };
}

const timeout = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
const network = () => new TypeError("fetch failed");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const engine = (maxMs = 60_000) => tripoEngine("chave-de-teste", "modelo-teste", 1, maxMs).model3d;

describe("motor 3D do Tripo (simulado)", () => {
  it("caminho feliz: envia a foto, acompanha a tarefa e baixa o .glb", async () => {
    fakeTripo({
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [ok({ status: "running" }), ok({ status: "success", output: { model_url: "https://cdn/modelo-final.glb" }, credits_consumed: 30 })],
      "modelo-final.glb": [{ status: 200 }],
    });
    const { dir, file } = foto();
    const r = await engine()(file, dir, null, null);
    expect(r.meta).toMatchObject({ engine: "tripo", mode: "single", taskId: "t1", credits: 30 });
    expect(path.basename(r.glb)).toBe("modelo.glb");
  });

  it.each([
    [401, { code: 1002, message: "Unauthorized" }, /chave recusada.*TRIPO_API_KEY/],
    [403, null, /chave recusada/],
    [400, { code: 2010, message: "insufficient credit" }, /sem créditos no Tripo/],
    [429, null, /muitas tarefas seguidas/],
    [503, null, /serviço está com problema \(erro 503\)/],
  ])("erro %i ao criar a tarefa vira mensagem clara", async (status, body, message) => {
    fakeTripo({ "/files": [{ status, body }] });
    const { dir, file } = foto();
    await expect(engine()(file, dir, null, null)).rejects.toThrow(message);
  });

  it("chave nunca aparece na mensagem", async () => {
    fakeTripo({ "/files": [{ status: 401, body: null }] });
    const { dir, file } = foto();
    await expect(engine()(file, dir, null, null)).rejects.not.toThrow(/chave-de-teste/);
  });

  it("sem resposta (tempo) ou sem rede ao enviar a foto: mensagem em português", async () => {
    const { dir, file } = foto();
    fakeTripo({ "/files": [timeout()] });
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/Tripo: o Tripo não respondeu em 2 min/);
    fakeTripo({ "/files": [network()] });
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/não foi possível falar com o serviço/);
  });

  it.each([
    ["failed", /a geração do 3D falhou/],
    ["cancelled", /cancelada/],
    ["banned", /recusada pela moderação/],
    ["expired", /expirou/],
    ["unknown", /não reconheceu a tarefa/],
  ])("tarefa %s para na hora com o motivo", async (status, message) => {
    const calls = fakeTripo({
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [ok({ status })],
    });
    const { dir, file } = foto();
    await expect(engine()(file, dir, null, null)).rejects.toThrow(message);
    expect(calls.filter((c) => c === "/tasks/t1")).toHaveLength(1);
  });

  it("um soluço da rede ao acompanhar a tarefa não perde o 3D (já pago)", async () => {
    fakeTripo({
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [network(), { status: 502, body: null }, ok({ status: "success", output: { model_url: "https://cdn/modelo-final.glb" } })],
      "modelo-final.glb": [{ status: 200 }],
    });
    const { dir, file } = foto();
    const r = await engine()(file, dir, null, null);
    expect(r.meta.taskId).toBe("t1");
  });

  it("falhas seguidas ao acompanhar: desiste com a mensagem da última", async () => {
    fakeTripo({
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [timeout()],
    });
    const { dir, file } = foto();
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/não respondeu/);
  });

  it("chave recusada no meio do acompanhamento não fica tentando", async () => {
    const calls = fakeTripo({
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [{ status: 401, body: null }],
    });
    const { dir, file } = foto();
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/chave recusada/);
    expect(calls.filter((c) => c === "/tasks/t1")).toHaveLength(1);
  });

  it("passou do tempo máximo: desiste com aviso", async () => {
    fakeTripo({
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [ok({ status: "running" })],
    });
    const { dir, file } = foto();
    await expect(engine(0)(file, dir, null, null)).rejects.toThrow(/o 3D passou de 0 minutos/);
  });

  it("download do .glb que cai ou demora: mensagem clara", async () => {
    const base = {
      "/files": [ok({ file_token: "tok" })],
      "/generation/image-to-model": [ok({ task_id: "t1" })],
      "/tasks/t1": [ok({ status: "success", output: { model_url: "https://cdn/modelo-final.glb" } })],
    };
    const { dir, file } = foto();
    fakeTripo({ ...base, "modelo-final.glb": [timeout()] });
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/o download do 3D não respondeu em 5 min/);
    fakeTripo({ ...base, "modelo-final.glb": [{ status: 404 }] });
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/falha ao baixar o 3D \(erro 404\)/);
    fakeTripo({ ...base, "/tasks/t1": [ok({ status: "success", output: {} })] });
    await expect(engine()(file, dir, null, null)).rejects.toThrow(/terminou sem arquivo 3D/);
  });

  it("mensagem de falha desconhecida usa o texto do Tripo", () => {
    expect(tripoFailureMessage(400, { code: 1004, message: "bad image" })).toEqual({ message: "bad image", retryable: false });
  });
});

describe("tarefa da fila com erro do Tripo", () => {
  it("vira falha com a mensagem no painel, sem apagar nem mexer no produto", async () => {
    const updates: { table: string; values: Record<string, unknown> }[] = [];
    const chain = (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
      q.single = async () => (table === "products" ? { data: { id: "p1", name: "Poltrona", dimensions: {} }, error: null } : { data: null, error: null });
      q.maybeSingle = async () => ({ data: null, error: null });
      q.update = (values: Record<string, unknown>) => {
        updates.push({ table, values });
        return { eq: async () => ({ error: null }) };
      };
      return q;
    };
    const supabase = {
      from: chain,
      storage: { from: () => ({ download: async () => ({ data: new Blob([new Uint8Array([1, 2, 3])]), error: null }), remove: async () => ({}) }) },
    };
    const engines = {
      model3d: async () => {
        throw Object.assign(new Error("Tripo: sem créditos no Tripo. Recarregue a conta."), { retryable: false });
      },
    };
    const status = await processJob(supabase, { id: "j1", kind: "model_3d", product_id: "p1", input_path: "products/p1/foto.jpg" }, engines, {
      model_3d: "Tripo teste",
    });
    expect(status).toBe("failed");
    expect(updates).toEqual([
      { table: "ai_jobs", values: expect.objectContaining({ status: "failed", error: "Tripo: sem créditos no Tripo. Recarregue a conta.", engine: "Tripo teste" }) },
    ]);
    expect(updates.some((u) => u.table === "products")).toBe(false);
  });
});
