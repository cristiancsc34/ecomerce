-- =============================================================================
-- Vitrine de demonstração (issue #29).
--
-- O visitante passa a ler, além dos produtos publicados, os produtos de
-- demonstração em rascunho (is_demo = true, status = 'draft'), com as suas
-- variações e mídias, para a loja apresentar fotos, 3D e AR antes do
-- lançamento. Eles continuam sem poder ser publicados
-- (products_demo_never_published) e sem virar pedido (place_site_order só
-- aceita publicado e não demonstração). A vitrine nunca mostra o preço deles.
--
-- Para tirar todos da vitrine: desmarcar is_demo (botão no painel, Produtos).
-- Eles voltam a ser rascunho comum, invisível ao público.
--
-- PENDENTE: aplicar no Supabase do projeto só com o ok do Cristian, junto do
-- deploy aprovado (e com a trava de indexação, issue #17, no ar antes ou junto).
-- Rollback: rodar de novo as políticas de 20261027000100_catalog.sql e
-- 20261028000200_catalog_photos.sql (sem a cláusula da demonstração).
-- =============================================================================

-- Produto que o público pode ver: publicado e real, ou demonstração em rascunho.
create or replace function private.product_publicly_visible(p_status text, p_is_demo boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_status = 'published' and not p_is_demo) or (p_is_demo and p_status = 'draft');
$$;

comment on function private.product_publicly_visible(text, boolean) is
  'Vitrine (issue #29): publicado e real, ou demonstração em rascunho (só para apresentar, nunca à venda).';

grant execute on function private.product_publicly_visible(text, boolean) to anon, authenticated;

-- Produtos -------------------------------------------------------------------
drop policy "Público lê produtos publicados" on public.products;
create policy "Público lê produtos publicados"
  on public.products for select
  to anon
  using (private.product_publicly_visible(status::text, is_demo));

drop policy "Equipe lê todos os produtos; demais usuários só os publicados" on public.products;
create policy "Equipe lê todos os produtos; demais usuários só os publicados"
  on public.products for select
  to authenticated
  using (private.product_publicly_visible(status::text, is_demo) or (select private.is_staff()));

-- Variações ------------------------------------------------------------------
drop policy "Público lê variações de produtos publicados" on public.product_variants;
create policy "Público lê variações de produtos publicados"
  on public.product_variants for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and private.product_publicly_visible(p.status::text, p.is_demo)
    )
    or (select private.is_staff())
  );

-- Mídia (imagem de IA continua só depois de aprovada) -----------------------
drop policy "Público lê mídia de produtos publicados" on public.product_media;
create policy "Público lê mídia de produtos publicados"
  on public.product_media for select
  to anon, authenticated
  using (
    (
      exists (
        select 1 from public.products p
        where p.id = product_id and private.product_publicly_visible(p.status::text, p.is_demo)
      )
      and (not ai_generated or approved_at is not null)
    )
    or (select private.is_staff())
  );
