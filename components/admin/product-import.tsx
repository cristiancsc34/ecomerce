"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { importProductsAction, type ImportOutcome } from "@/lib/admin/actions/import";
import { uploadMediaAction } from "@/lib/admin/actions/media";
import { buildProductImport, productImportTemplate, type ImportContext, type ImportIssue } from "@/lib/import/products";
import { formatPrice } from "@/lib/catalog/money";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

type PhotoResult = { productName: string; fileName: string; error: string | null };

function IssueList({ title, issues, tone }: { title: string; issues: ImportIssue[]; tone: "danger" | "warning" }) {
  if (!issues.length) return null;
  return (
    <Notice tone={tone} title={`${title} (${issues.length})`}>
      <ul className="mt-1 max-h-72 space-y-1 overflow-y-auto">
        {issues.map((i, n) => (
          <li key={n}>
            <span className="font-semibold">Linha {i.line}:</span> {i.message}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/**
 * Importação do catálogo por planilha: baixar o modelo, escolher o CSV (e as
 * fotos), conferir o relatório e importar tudo como rascunho. As fotos sobem
 * uma por uma depois dos produtos, pela mesma validação do envio manual.
 */
export function ProductImport({ context }: { context: ImportContext }) {
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [photos, setPhotos] = useState<Map<string, File>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [photoResults, setPhotoResults] = useState<PhotoResult[]>([]);

  const preview = useMemo(() => (csv ? buildProductImport(csv.text, context) : null), [csv, context]);
  const templateHref = useMemo(() => `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${productImportTemplate()}`)}`, []);
  const listedPhotos = preview?.products.flatMap((p) => p.photos.map((ph) => ph.fileName)) ?? [];
  const missingPhotos = listedPhotos.filter((f) => !photos.has(f.toLowerCase()));

  async function readCsv(file: File | undefined) {
    setOutcome(null);
    setPhotoResults([]);
    setError(null);
    if (!file) return setCsv(null);
    // Excel em português salva CSV em Latin-1; o Google Planilhas, em UTF-8.
    const buffer = await file.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buffer);
    if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buffer);
    setCsv({ name: file.name, text });
  }

  function pickPhotos(files: FileList | null) {
    const map = new Map<string, File>();
    for (const f of Array.from(files ?? [])) map.set(f.name.toLowerCase(), f);
    setPhotos(map);
  }

  async function runImport() {
    if (!csv) return;
    setError(null);
    setBusy("Gravando os produtos…");
    const result = await importProductsAction(csv.text);
    if (!result.ok) {
      setBusy(null);
      return setError(result.error);
    }
    setOutcome(result.data);
    const results: PhotoResult[] = [];
    const queue = result.data.imported.flatMap((p) => p.photos.map((ph) => ({ product: p, photo: ph })));
    let done = 0;
    for (const { product, photo } of queue) {
      done += 1;
      setBusy(`Enviando fotos: ${done} de ${queue.length}…`);
      const file = photos.get(photo.fileName.toLowerCase());
      if (!file) {
        results.push({ productName: product.name, fileName: photo.fileName, error: "arquivo não foi escolhido" });
        continue;
      }
      const fd = new FormData();
      fd.set("file", file);
      fd.set("altText", photo.altText);
      const up = await uploadMediaAction(product.id, fd);
      results.push({ productName: product.name, fileName: photo.fileName, error: up.ok ? null : up.error });
    }
    setPhotoResults(results);
    setBusy(null);
  }

  if (outcome) {
    const photoErrors = photoResults.filter((r) => r.error);
    return (
      <div className="space-y-4" data-testid="importacao-resultado">
        <Notice tone={outcome.imported.length ? "success" : "warning"} title="Importação concluída" role="status">
          {outcome.imported.length} produto(s) gravados como rascunho ({outcome.imported.filter((p) => p.updated).length} atualizados).{" "}
          {photoResults.length ? `${photoResults.length - photoErrors.length} de ${photoResults.length} fotos enviadas.` : null} Nada foi
          publicado: confira cada produto e publique quando estiver pronto.
        </Notice>
        <IssueList title="Produtos que não entraram" issues={outcome.errors} tone="danger" />
        {photoErrors.length ? (
          <Notice tone="danger" title={`Fotos que não subiram (${photoErrors.length})`}>
            <ul className="mt-1 space-y-1">
              {photoErrors.map((r, n) => (
                <li key={n}>
                  {r.productName}, {r.fileName}: {r.error}
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
          {outcome.imported.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="min-w-0 truncate">{p.name}</span>
              <Link href={`/admin/produtos/${p.id}`} className="link inline-flex min-h-11 shrink-0 items-center">
                Abrir
              </Link>
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => (setOutcome(null), setCsv(null), setPhotos(new Map()), setPhotoResults([]))}>
          Importar outra planilha
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ol className="space-y-4">
        <li className="rounded-2xl border border-line bg-white p-4">
          <p className="font-semibold text-ink">1. Baixe o modelo e preencha</p>
          <p className="mt-1 text-sm text-muted">
            Uma linha por produto. Para tamanhos ou cores, repita o nome em várias linhas e preencha as colunas de variação. Listas
            (materiais, fotos) vão separadas por |. Campo vazio fica fora da loja: nada é inventado.
          </p>
          <a href={templateHref} download="modelo-produtos-azconfort.csv" className="link mt-2 inline-flex min-h-11 items-center text-sm">
            Baixar modelo da planilha (CSV)
          </a>
        </li>
        <li className="rounded-2xl border border-line bg-white p-4">
          <label htmlFor="importar-csv" className="font-semibold text-ink">
            2. Escolha a planilha salva em CSV
          </label>
          <input
            id="importar-csv"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => readCsv(e.target.files?.[0])}
            className="mt-2 block w-full text-sm"
          />
        </li>
        <li className="rounded-2xl border border-line bg-white p-4">
          <label htmlFor="importar-fotos" className="font-semibold text-ink">
            3. Escolha as fotos (opcional)
          </label>
          <p className="mt-1 text-sm text-muted">Os nomes dos arquivos precisam ser os da coluna &quot;fotos&quot;. Até 4 MB cada.</p>
          <input
            id="importar-fotos"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={(e) => pickPhotos(e.target.files)}
            className="mt-2 block w-full text-sm"
          />
          {photos.size ? <p className="mt-1 text-sm text-ink">{photos.size} foto(s) escolhida(s).</p> : null}
        </li>
      </ol>

      {preview ? (
        <div className="space-y-3" data-testid="importacao-previa">
          <Notice tone={preview.products.length ? "info" : "warning"} title={`Conferência de ${csv?.name}`}>
            {preview.products.length} produto(s) prontos para entrar como rascunho
            {preview.errors.length ? `; ${preview.errors.length} problema(s) para corrigir na planilha` : ""}.
          </Notice>
          <IssueList title="Corrija na planilha" issues={preview.errors} tone="danger" />
          <IssueList title="Avisos (entram assim mesmo)" issues={preview.warnings} tone="warning" />
          {missingPhotos.length ? (
            <Notice tone="warning" title={`Fotos da planilha que você ainda não escolheu (${missingPhotos.length})`}>
              {missingPhotos.join(", ")}
            </Notice>
          ) : null}
          {preview.products.length ? (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
              {preview.products.map((p) => (
                <li key={p.payload.slug} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{p.payload.name}</span>{" "}
                    <span className="text-muted">
                      · {p.categoryName} · {p.payload.variants.length ? `${p.payload.variants.length} variações` : p.payload.priceCents !== null ? formatPrice(p.payload.priceCents) : "sem preço"} ·{" "}
                      {p.photos.length} foto(s){p.existingId ? " · atualiza" : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button onClick={runImport} disabled={!preview.products.length} loading={busy !== null} loadingLabel={busy ?? "Importando…"}>
            Importar {preview.products.length} produto(s) como rascunho
          </Button>
        </div>
      ) : null}
    </div>
  );
}
