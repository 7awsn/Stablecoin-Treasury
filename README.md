# Stablecoin Treasury

Um painel de tesouraria para empresas que guardam dinheiro em stablecoins (USDC, USDT) espalhado por várias carteiras e redes.

A ideia é juntar num lugar só as perguntas que um time financeiro faz o tempo todo: quanto temos, quanto dá pra usar agora, onde está o dinheiro, quanto entrou e saiu, e se os nossos números batem com o que a blockchain mostra.

Fiz como projeto de estudo/portfólio, pra entender melhor infraestrutura de stablecoins e tesouraria (a parte de produto e a parte técnica).

> As operações internas (carteiras, movimentações, conversões) são **simuladas**, não mexe com dinheiro real. Os dados de mercado é que vêm ao vivo de APIs públicas.

## O que dá pra fazer

- **Visão geral**: total, disponível, em trânsito, entradas e saídas, alertas
- **Tesouraria**: quanto tem de cada moeda, em cada rede e carteira
- **Carteiras e transações**: por rede (Ethereum, Polygon, Arbitrum, Base, Tron), com filtros e link pro explorer
- **Liquidez**: alerta quando o saldo disponível numa rede fica abaixo do mínimo
- **Conciliação**: compara os registros internos com o que a blockchain mostra e aponta divergências
- **On/off-ramp**: simula conversão R$ ⇄ USDC mostrando cotação, spread e taxas
- Interface em **português e inglês**

Um detalhe que achei importante: o sistema separa **saldo total**, **disponível** e **em trânsito**. São três coisas que parecem iguais mas não são, e confundir isso causa erro de tesouraria.

## De onde vêm os dados

- **Mercado** (preço, market cap, distribuição por rede): ao vivo do **CoinGecko** e **DefiLlama**
- **Operações internas**: simuladas
- Cada número na tela mostra se é **real**, **simulado** ou **calculado**, pra nunca misturar

## Stack

React + TypeScript no front, Node + Express no back, PostgreSQL com Prisma, Docker. Testes com Vitest nas regras financeiras.

## Como rodar

Com Docker:

```bash
docker compose up --build
```

- App: http://localhost:5173
- API: http://localhost:4000

Tem também um modo sem Docker usando SQLite (passo a passo em [`docs/`](docs/)).

## Observações

- É um MVP, um projeto de estudo, não um produto em produção.
- As carteiras de exemplo usam endereços fictícios. A leitura de saldo on-chain real (via viem) funciona com endereços reais.
- A cotação de câmbio fiduciário (BRL/EUR) é um valor fixo simulado. Conversões USD ⇄ stablecoin usam preço real.

Quem quiser ver a arquitetura por dentro (modelo de dados, conciliação, etc.) tem mais detalhes em [`docs/`](docs/).
