// Gera supabase/padrao.sql a partir de supabase/padrao.json.
// Uso: npm run sql:padrao
import fs from 'node:fs';

const dir = new URL('./', import.meta.url);
const dados = JSON.parse(fs.readFileSync(new URL('padrao.json', dir), 'utf8'));
const json = JSON.stringify({ config: dados.config, participantes: dados.participantes, premios: dados.premios });
if (json.includes('$padrao$')) throw new Error('O texto $padrao$ não pode aparecer nos dados.');

const sql = `-- Gerado por supabase/gerar-padrao.mjs a partir de padrao.json. Não edite à mão.
-- Rode no SQL Editor do Supabase depois do schema.sql.
-- Guarda os dados padrão (usados por "Restaurar padrão") e, se o banco estiver vazio, carrega eles.

insert into public.padrao (id, dados) values (1, $padrao$${json}$padrao$::jsonb)
on conflict (id) do update set dados = excluded.dados;

do $$
begin
  if not exists (select 1 from public.participantes) and not exists (select 1 from public.premios) then
    perform public._carregar_padrao();
  end if;
end $$;
`;
fs.writeFileSync(new URL('padrao.sql', dir), sql);
console.log(`supabase/padrao.sql gerado: ${dados.participantes.length} participantes, ${dados.premios.length} prêmios.`);
