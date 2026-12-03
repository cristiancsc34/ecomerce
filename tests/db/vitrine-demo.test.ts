import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDatabase, productPayload } from "./helpers";

/**
 * Vitrine de demonstração (issue #29, migração 20261202000100_vitrine_demo.sql): o visitante lê os produtos de
 * demonstração em rascunho, com mídia e variações, mas não lê rascunho comum, não lê demonstração arquivada e
 * continua sem conseguir publicar demonstração ou fazer pedido com ela.
 */

let db: PGlite;
let categoryId: string;

beforeAll(async () => {
  db = await createDatabase({ seed: false });
  categoryId = (await db.query<{ id: string }>("select id from public.categories where slug = 'cadeiras'")).rows[0].id;
});

async function createProduct(overrides: Record<string, unknown> = {}): Promise<string> {
  return as(db, "admin", async (tx) => {
    const r = await tx.query<{ save_product: string }>("select public.save_product(null, $1::jsonb)", [
      JSON.stringify(productPayload({ categoryId, ...overrides })),
    ]);
    return r.rows[0].save_product;
  });
}

async function addMedia(productId: string, { aiGenerated = false } = {}): Promise<string> {
  return as(db, "admin", async (tx) => {
    const r = await tx.query<{ id: string }>(
      `insert into public.product_media (product_id, storage_path, media_type, alt_text, is_primary, is_illustrative, width, height, ai_generated)
       values ($1, $2, 'image', 'Foto da poltrona azul de frente', $3, false, 1200, 900, $4) returning id`,
      [productId, `products/${productId}/${Math.random().toString(36).slice(2)}.jpg`, !aiGenerated, aiGenerated],
    );
    return r.rows[0].id;
  });
}

async function markDemo(productId: string, isDemo = true) {
  await as(db, "admin", (tx) => tx.query("update public.products set is_demo = $2 where id = $1", [productId, isDemo]));
}

async function anonProductIds(): Promise<string[]> {
  const r = await as(db, "anon", (tx) => tx.query<{ id: string }>("select id from public.products"));
  return r.rows.map((x) => x.id);
}

describe("vitrine de demonstração (RLS)", () => {
  it("visitante lê a demonstração em rascunho, com a mídia aprovada", async () => {
    const id = await createProduct({ name: "Poltrona Azul" });
    const photo = await addMedia(id);
    const aiPending = await addMedia(id, { aiGenerated: true });
    await markDemo(id);

    expect(await anonProductIds()).toContain(id);
    const media = await as(db, "anon", (tx) => tx.query<{ id: string }>("select id from public.product_media where product_id = $1", [id]));
    const mediaIds = media.rows.map((m) => m.id);
    expect(mediaIds).toContain(photo);
    // Imagem de IA sem aprovação continua escondida.
    expect(mediaIds).not.toContain(aiPending);
  });

  it("cliente logado (fora da equipe) vê o mesmo que o visitante", async () => {
    const id = await createProduct({ name: "Cadeira Cinza" });
    await markDemo(id);
    const r = await as(db, "outsider", (tx) => tx.query<{ id: string }>("select id from public.products where id = $1", [id]));
    expect(r.rows).toHaveLength(1);
  });

  it("rascunho comum continua invisível", async () => {
    const id = await createProduct({ name: "Rascunho Real" });
    expect(await anonProductIds()).not.toContain(id);
  });

  it("desmarcar a demonstração tira da vitrine", async () => {
    const id = await createProduct({ name: "Cadeira Preta" });
    await markDemo(id);
    expect(await anonProductIds()).toContain(id);
    await markDemo(id, false);
    expect(await anonProductIds()).not.toContain(id);
  });

  it("demonstração arquivada não aparece", async () => {
    const id = await createProduct({ name: "Demo Arquivada" });
    await markDemo(id);
    await as(db, "admin", (tx) => tx.query("update public.products set status = 'archived' where id = $1", [id]));
    expect(await anonProductIds()).not.toContain(id);
  });

  it("demonstração continua sem poder ser publicada", async () => {
    const id = await createProduct({ name: "Demo Publicar" });
    await markDemo(id);
    await expect(
      as(db, "admin", (tx) => tx.query("update public.products set status = 'published' where id = $1", [id])),
    ).rejects.toThrow(/demonstração/);
  });

  it("visitante continua sem escrever em produto de demonstração", async () => {
    const id = await createProduct({ name: "Demo Escrita" });
    await markDemo(id);
    await expect(as(db, "anon", (tx) => tx.query("update public.products set name = 'x' where id = $1", [id]))).rejects.toThrow(
      /permission denied/,
    );
  });
});
