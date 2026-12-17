# Sorteio DPL Construções

Sistema de sorteio ao vivo em React (Vite) com um servidor Node (Express + Socket.IO).

- **Telão (público):** qualquer pessoa com o link acompanha o sorteio em tempo real, no celular ou no computador, **sem login**.
- **Painel (admin):** exige usuário e senha. É lá que se cadastram/importam participantes e prêmios, se faz o sorteio, se anulam ausentes e se baixam os resultados.
- Já vem com os **299 colaboradores** da planilha (Postline, DPL MA, DPL PI e Linha Viva) e os prêmios **Liquidificador, Furadeira e R$ 100,00**.

## Requisitos

- [Node.js](https://nodejs.org) 18 ou mais novo (recomendado 20 LTS).

## Como rodar no seu computador

```bash
npm install
npm run build
npm start
```

Abra:

- Telão: http://localhost:3001/
- Painel: http://localhost:3001/#/admin

**Login padrão:** e-mail `gualter.junior@dpl.srv.br`, senha `Dpl@2027` (o e-mail não diferencia maiúsculas). Para trocar, veja abaixo.

### Trocar usuário e senha

Defina as variáveis de ambiente ao iniciar:

```bash
# Linux / macOS
ADMIN_USER=nome@dpl.srv.br ADMIN_PASSWORD=MinhaSenhaForte npm start

# Windows (PowerShell)
$env:ADMIN_USER="nome@dpl.srv.br"; $env:ADMIN_PASSWORD="MinhaSenhaForte"; npm start
```

Outras variáveis: `PORT` (padrão 3001) e `DATA_DIR` (pasta onde os dados ficam salvos, padrão `./data`).

### Modo desenvolvimento

```bash
npm run dev
```

Abre o Vite em http://localhost:5173 com recarga automática, falando com o servidor na porta 3001.

## Como as pessoas acompanham

- **Mesma rede Wi-Fi:** descubra o IP do computador que está rodando (ex.: `192.168.0.10`) e mande `http://192.168.0.10:3001/`. Pode ser preciso liberar a porta 3001 no firewall do Windows.
- **Pela internet:** publique em um serviço que rode Node, como Render, Railway ou uma VPS:
  - Comando de build: `npm install && npm run build`
  - Comando de início: `npm start`
  - Variáveis: `ADMIN_PASSWORD` (obrigatório trocar). Se o serviço apaga arquivos a cada deploy, aponte `DATA_DIR` para um disco persistente.
  - Também há um `Dockerfile` pronto.

## Funcionalidades

- Sorteio feito no servidor com gerador aleatório criptográfico (`crypto.randomInt`), transmitido para todas as telas ao mesmo tempo.
- Opção de **não sortear o mesmo nome duas vezes** (ligada por padrão).
- Prêmios com quantidade, ordem e restrição opcional por base. Nome, quantidade e base podem ser editados a qualquer momento (botão **Editar**); mudar o nome corrige também os resultados já sorteados.
- **Anular (ausente):** invalida o resultado, devolve o prêmio e tira a pessoa do sorteio.
- Importação por planilha (.xls, .xlsx, .csv, .ods) de participantes (todas as abas; a coluna "Nome" é obrigatória) e de prêmios (coluna "Prêmio" e "Quantidade"), ou lista colada.
- Busca e filtro por base, tirar/incluir participantes.
- Resultados em planilha (.csv, abre no Excel).
- Tela cheia para projetor, tempo de suspense ajustável, mostrar ou ocultar chapa/base.
- **Restaurar padrão:** volta à lista original de colaboradores e prêmios.

Os dados ficam em `data/db.json`. Para recomeçar do zero, pare o servidor e apague essa pasta.

## Estrutura

```
server/index.js   servidor (API, login, tempo real, sorteio)
server/seed.json  dados padrão (colaboradores e prêmios)
src/              aplicativo React
  components/     Telão, Painel, Login, Logo
  planilha.js     leitura de planilhas
  store.js        conexão em tempo real
```
