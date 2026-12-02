-- =============================================================================
-- Pagamento online plugável (Mercado Pago, modo simulado e os próximos).
--
-- O cliente faz o pedido no site e paga na página segura do provedor (Pix,
-- cartão ou boleto). O pedido só vira "pago" pelo aviso do provedor, conferido
-- no servidor (assinatura e consulta à API do provedor), nunca pelo navegador.
--
--   payment_charges              → cada cobrança criada no provedor para um pedido
--   public.confirm_order_payment → grava o resultado do provedor e, se pago,
--                                  passa o pedido de "recebido" para "pago"
--                                  (idempotente: aviso repetido não muda nada)
--
-- Só o servidor (chave de serviço) grava cobranças e confirma pagamento. A equipe
-- lê as cobranças no painel. O cliente não lê a tabela.
--
-- PENDENTE: aplicar no Supabase do projeto só com o ok do Cristian, quando o
-- provedor de pagamento for escolhido. Sem ela, o site continua como hoje
-- (a loja envia a cobrança e confirma pelo painel).
-- =============================================================================

create table public.payment_charges (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  provider text not null constraint payment_charges_provider check (provider ~ '^[a-z0-9_]{2,30}$'),
  provider_charge_id text not null constraint payment_charges_provider_charge_id check (char_length(provider_charge_id) between 1 and 120),
  status text not null default 'pendente'
    constraint payment_charges_status check (status in ('pendente', 'pago', 'falhou', 'estornado', 'expirado')),
  amount_cents integer not null constraint payment_charges_amount check (amount_cents > 0),
  checkout_url text constraint payment_charges_checkout_url check (checkout_url ~ '^(https://|/)' and char_length(checkout_url) <= 1000),
  expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_charges_unique unique (provider, provider_charge_id)
);

create index payment_charges_order_idx on public.payment_charges (order_id, created_at desc);

comment on table public.payment_charges is 'Cobranças criadas no provedor de pagamento (uma ou mais por pedido). Gravadas só pelo servidor.';

alter table public.payment_charges enable row level security;

create policy "Equipe lê cobranças" on public.payment_charges for select to authenticated using ((select private.is_staff()));

revoke all on public.payment_charges from anon, authenticated;
grant select on public.payment_charges to authenticated;
grant select, insert, update on public.payment_charges to service_role;

create trigger payment_charges_touch before update on public.payment_charges
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Resultado do provedor. p_status: pendente | pago | falhou | estornado | expirado.
-- Devolve: 'confirmado' (pedido passou a pago), 'ja_pago', 'registrado' (só a
-- cobrança mudou) ou erro (cobrança desconhecida, valor diferente do pedido).
-- -----------------------------------------------------------------------------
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

  if p_status = 'pago' then
    -- O valor pago precisa ser o do pedido (aviso com outro valor não confirma nada).
    if p_amount_cents is distinct from v_order.total_cents or p_amount_cents is distinct from v_charge.amount_cents then
      raise exception 'Valor pago diferente do pedido.' using errcode = '22023';
    end if;
  end if;

  if v_charge.status = 'pago' and p_status = 'pendente' then
    -- Aviso atrasado não desfaz pagamento.
    return 'ja_pago';
  end if;

  update public.payment_charges set
    status = p_status,
    paid_at = case when p_status = 'pago' then coalesce(paid_at, now()) else paid_at end
  where id = v_charge.id;

  if p_status <> 'pago' then
    return 'registrado';
  end if;

  if v_order.status <> 'recebido' then
    return 'ja_pago';
  end if;

  update public.orders set status = 'pago', paid_at = coalesce(paid_at, now()) where id = v_order.id;
  insert into public.order_events (order_id, status, public_note, internal_note)
  values (v_order.id, 'pago', 'Pagamento confirmado.', 'Confirmado pelo aviso do provedor ' || p_provider || ' (' || p_provider_charge_id || ').');
  return 'confirmado';
end;
$$;

revoke all on function public.confirm_order_payment(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.confirm_order_payment(text, text, text, integer) to service_role;
