-- =============================================================================
-- Pagamento online: segundo pagamento do mesmo pedido (ou pagamento de pedido
-- cancelado) vira alerta para a equipe.
--
-- Com a Blu o cliente pode ter um Pix e um link de cartão abertos ao mesmo
-- tempo. Se pagar os dois, ou pagar um Pix copiado antes de a loja cancelar o
-- pedido, o dinheiro entra e antes ninguém ficava sabendo ('ja_pago' em
-- silêncio). Agora a cobrança é marcada como paga, o pedido não muda e a equipe
-- vê o alerta nas observações internas para devolver o valor ao cliente.
--
-- Devolve 'pago_duplicado' nesse caso. Os outros resultados não mudam
-- ('confirmado', 'ja_pago', 'registrado', 'divergente', 'estorno_apos_pago').
--
-- PENDENTE: aplicar no Supabase do projeto só com o ok do Cristian, junto com
-- 20261202000200_pagamento_online.sql.
-- =============================================================================

create or replace function public.confirm_order_payment(
  p_provider text,
  p_provider_charge_id text,
  p_status text,
  p_amount_cents integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_charge public.payment_charges%rowtype;
  v_order public.orders%rowtype;
  v_alert text;
begin
  if p_status not in ('pendente', 'pago', 'falhou', 'estornado', 'expirado') then
    raise exception 'Situação de pagamento inválida.' using errcode = '22023';
  end if;

  select * into v_charge from public.payment_charges
    where provider = p_provider and provider_charge_id = p_provider_charge_id
    for update;
  if not found then
    raise exception 'Cobrança não encontrada.' using errcode = 'P0002';
  end if;

  select * into v_order from public.orders where id = v_charge.order_id for update;

  if v_charge.status = 'pago' then
    if p_status = 'estornado' then
      -- Estorno depois do pagamento: marca a cobrança e avisa a equipe. O pedido fica como está (a equipe decide).
      update public.payment_charges set status = 'estornado' where id = v_charge.id;
      v_alert := '[Pagamento ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || '] '
        || p_provider || ' avisou ESTORNO da cobrança ' || p_provider_charge_id
        || ' depois do pagamento confirmado. Confira no provedor e, se for o caso, cancele o pedido.';
      update public.orders set internal_notes = right(concat_ws(E'\n', internal_notes, v_alert), 2000) where id = v_order.id;
      return 'estorno_apos_pago';
    end if;
    -- Aviso atrasado (pendente, falhou, expirado) ou pago repetido não desfaz nem refaz nada.
    return 'ja_pago';
  end if;

  if p_status = 'pago'
    and (p_amount_cents is distinct from v_order.total_cents or p_amount_cents is distinct from v_charge.amount_cents) then
    -- Valor pago diferente do pedido: não confirma nada. Marca a cobrança e avisa a equipe uma vez só.
    if v_charge.status <> 'divergente' then
      update public.payment_charges set status = 'divergente' where id = v_charge.id;
      v_alert := '[Pagamento ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || '] '
        || p_provider || ' avisou pagamento da cobrança ' || p_provider_charge_id || ' com valor ('
        || coalesce(p_amount_cents::text, 'sem valor') || ' centavos) diferente do pedido (' || v_order.total_cents
        || ' centavos). O pedido não foi marcado como pago: confira no provedor.';
      update public.orders set internal_notes = right(concat_ws(E'\n', internal_notes, v_alert), 2000) where id = v_order.id;
    end if;
    return 'divergente';
  end if;

  update public.payment_charges set
    status = p_status,
    paid_at = case when p_status = 'pago' then coalesce(paid_at, now()) else paid_at end
  where id = v_charge.id;

  if p_status <> 'pago' then
    return 'registrado';
  end if;

  if v_order.status <> 'recebido' then
    -- Esta cobrança acabou de ser paga, mas o pedido já estava pago por outra cobrança (ou cancelado): o cliente
    -- pagou em dobro. O pedido não muda; a equipe é avisada para devolver o valor.
    v_alert := '[Pagamento ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || '] '
      || p_provider || ' confirmou o pagamento da cobrança ' || p_provider_charge_id || ' (' || p_amount_cents
      || ' centavos), mas o pedido já estava "' || v_order.status || '". Pagamento em dobro ou de pedido encerrado:'
      || ' confira no provedor e devolva o valor ao cliente.';
    update public.orders set internal_notes = right(concat_ws(E'\n', internal_notes, v_alert), 2000) where id = v_order.id;
    return 'pago_duplicado';
  end if;

  update public.orders set status = 'pago', paid_at = coalesce(paid_at, now()) where id = v_order.id;
  insert into public.order_events (order_id, status, public_note, internal_note)
  values (v_order.id, 'pago', 'Pagamento confirmado.', 'Confirmado pelo aviso do provedor ' || p_provider || ' (' || p_provider_charge_id || ').');
  return 'confirmado';
end;
$$;

revoke all on function public.confirm_order_payment(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.confirm_order_payment(text, text, text, integer) to service_role;
