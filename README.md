# Sorteio DPL Construções

Sistema de sorteio ao vivo em React (Vite) com [Supabase](https://supabase.com) (banco, login e tempo real). O site é só frontend e pode ficar no Vercel.

- **Telão (público):** qualquer pessoa com o link acompanha o sorteio em tempo real, no celular ou no computador, **sem login**.
- **Painel (admin):** exige e-mail e senha. É lá que se cadastram/importam participantes e prêmios, se faz o sorteio, se anulam ausentes e se baixam os resultados.
- Já vem com os **23 colaboradores** da Linha Viva AT (PI e MA) e os prêmios **Liquidificador, Furadeira e R$ 100,00**.

## Configurar o Supabase (uma vez)

1. Crie um projeto em [supabase.com](https://supabase.com) (o plano grátis serve).
2. No **SQL Editor**, rode o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e depois o de [`supabase/padrao.sql`](supabase/padrao.sql).
3. Em **Authentication → Users → Add user**, crie o usuário do painel com e-mail e senha (marque *Auto Confirm User*).
4. No **SQL Editor**, dê acesso ao painel para esse usuário:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'nome@dpl.srv.br';
   ```
   Repita para cada pessoa que pode usar o painel. Para tirar o acesso: `delete from public.admins where user_id = (select id from auth.users where email = '...');`
5. Em **Authentication → Sign In / Providers**, desligue *Allow new users to sign up*. (Mesmo ligado, quem se cadastra sozinho não entra no painel, mas é melhor desligar.)
6. Em **Project Settings → API**, copie a **Project URL** e a chave **anon** (ou *publishable*).

A chave anon pode ficar no site: ela é pública por natureza. Quem protege os dados são as regras do banco (o site só lê o estado e só admins conseguem mudar alguma coisa).

## Publicar no Vercel

No projeto do Vercel, em **Settings → Environment Variables**, crie:

- `VITE_SUPABASE_URL` = Project URL
- `VITE_SUPABASE_ANON_KEY` = chave anon/publishable

Depois faça um novo deploy (as variáveis entram no build). O Vercel detecta o Vite sozinho: build `npm run build`, pasta `dist`.

- Telão: `https://seu-site.vercel.app/`
- Painel: `https://seu-site.vercel.app/#/admin`

## Rodar no seu computador

Copie `.env.example` para `.env` e preencha com os dados do passo 6. Depois:

```bash
npm install
npm run dev
```

Abre em http://localhost:5173 (painel em `/#/admin`). Ele usa o mesmo banco do Supabase que o site publicado.

### Mudar os dados padrão

O botão **Restaurar padrão** usa [`supabase/padrao.json`](supabase/padrao.json). Se editar esse arquivo, rode `npm run sql:padrao` e rode de novo o `supabase/padrao.sql` gerado no SQL Editor (ele só troca os dados atuais se o banco estiver vazio).

## Funcionalidades

- Sorteio feito no banco (função `sortear` no Supabase) com gerador aleatório criptográfico (`gen_random_bytes`), transmitido para todas as telas ao mesmo tempo.
- Opção de **não sortear o mesmo nome duas vezes** (ligada por padrão).
- Prêmios com quantidade, ordem e restrição opcional por base. Nome, quantidade e base podem ser editados a qualquer momento (botão **Editar**); mudar o nome corrige também os resultados já sorteados.
- **Anular (ausente):** invalida o resultado, devolve o prêmio e tira a pessoa do sorteio.
- Importação por planilha (.xls, .xlsx, .csv, .ods) de participantes (todas as abas; a coluna "Nome" é obrigatória) e de prêmios (coluna "Prêmio" e "Quantidade"), ou lista colada.
- Busca e filtro por base, tirar/incluir participantes.
- Resultados em planilha (.csv, abre no Excel).
- Tela cheia para projetor, tempo de suspense ajustável, mostrar ou ocultar chapa/base.
- **Restaurar padrão:** volta à lista original de colaboradores e prêmios.

Os dados ficam no Postgres do Supabase (tabelas `estado`, `participantes`, `premios` e `resultados`).

No plano grátis, o tempo real do Supabase aceita até 200 telas abertas ao mesmo tempo.

## Estrutura

```
supabase/schema.sql        tabelas, regras de acesso e as ações do painel (sorteio etc.)
supabase/padrao.json       dados padrão (colaboradores e prêmios)
supabase/padrao.sql        gerado a partir do padrao.json (npm run sql:padrao)
src/                       aplicativo React
  components/              Telão, Painel, Login, Logo
  planilha.js              leitura de planilhas
  store.js                 conexão com o Supabase e tempo real
```
