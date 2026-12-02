-- Acesso do service_role (chave de serviço, usada só no servidor) ao schema public.
--
-- Por quê: projetos novos do Supabase (ex.: o criado em 02/12/2026 na organização nova da AzConfort)
-- vêm com privilégios padrão diferentes no public. Neles, o service_role não recebe SELECT/INSERT/
-- UPDATE/DELETE nas tabelas, nem EXECUTE nas funções, nem uso das sequências que as migrations criam.
-- No Supabase local e nos projetos antigos ele recebia tudo isso pelos privilégios padrão, e o código
-- do servidor depende disso: avisos de pedido (lib/notifications), integração Trama (lib/trama),
-- links de acesso (lib/admin/access-links.ts), estúdio de IA na nuvem (lib/ai-cloud, scripts/ai-pipeline.mjs),
-- scripts/create-admin.mjs e scripts/gerar-usdz.mjs.
--
-- O que muda: só o service_role. anon e authenticated continuam exatamente como estavam (RLS, políticas
-- e grants das migrations anteriores não mudam). Onde o service_role já tinha esses acessos (Supabase
-- local, projeto antigo), estes GRANTs não alteram nada.

grant usage on schema public to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select, update on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Para as tabelas, sequências e funções que migrations futuras criarem no public.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select, update on sequences to service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
