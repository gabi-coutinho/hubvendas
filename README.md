# HubVendas — Gestão Multicanal para Marketplaces

Projeto Integrador · **Laboratório de Banco de Dados** · FATEC Americana · Prof. Eduardo Penhachek
Tema: **Marketplace**

## O problema
Lojistas que vendem em vários marketplaces ao mesmo tempo (Mercado Livre, Shopee, Amazon, Magalu, Shein, TikTok Shop) precisam controlar em um só lugar:
- o **mesmo produto anunciado em vários canais**, cada um com preço e comissão diferentes;
- **kits** formados por outros produtos (ex.: "Kit 3 Sacos a Vácuo" usa 3 unidades do SKU simples);
- **estoque em vários depósitos** (depósito próprio, Full do Mercado Livre, Amazon FBA);
- **pedidos** vindos de todos os canais;
- e principalmente evitar **vender abaixo do preço mínimo** (prejuízo depois da comissão).

## A solução
Uma aplicação web com login que centraliza produtos, anúncios, estoque e pedidos, com filtros e alertas, sobre um banco relacional.

**Arquitetura** (sem conexão direta do frontend com o banco):
```
FRONTEND (public/)  →  BACKEND / API REST (server/, Express + JWT)  →  BANCO (SQLite)
```

## Tecnologias
| Camada | Tecnologia |
|---|---|
| Banco | SQLite 3 (`better-sqlite3`), FKs ativadas com `PRAGMA foreign_keys = ON` |
| Backend | Node.js + Express |
| Autenticação | bcrypt (hash de senha) + JWT (token de sessão, 8h) |
| Frontend | HTML, CSS e JavaScript puro |

## Banco de dados
**11 tabelas**, **13 chaves estrangeiras**, 3 views, 1 trigger, 6 índices e **mais de 800 registros** fictícios.

```
usuario 1──N loja 1──N produto N──1 categoria
                         │  ▲
                         │  └── kit_componente (produto ↔ produto: kit → componentes)
                         ├──N anuncio N──1 canal
                         └──N estoque N──1 deposito
loja 1──N pedido N──1 canal
pedido 1──N item_pedido N──1 anuncio
```

| Tabela | Função | Destaques de integridade |
|---|---|---|
| `usuario` | Login | `email UNIQUE NOT NULL`, `senha_hash` (bcrypt), `CHECK perfil IN ('admin','operador')`, `DEFAULT` |
| `loja` | Empresa vendedora | FK → usuario, `cnpj UNIQUE`, `CHECK length = 14` |
| `canal` | Marketplace | `nome UNIQUE`, `comissao_pct DEFAULT 12 CHECK 0–50` |
| `categoria` | Categoria do produto | `nome UNIQUE` |
| `produto` | Produto simples ou kit | FK → loja e categoria, `sku UNIQUE`, `CHECK custo > 0`, `CHECK preco_minimo >= custo` |
| `kit_componente` | Composição dos kits | PK composta, 2 FKs para produto (auto-relacionamento), `CHECK id_kit <> id_componente` |
| `anuncio` | Produto publicado em um canal | FK → produto e canal, `UNIQUE(produto, canal)`, `UNIQUE(canal, codigo_canal)` |
| `deposito` | Local de estoque | `nome UNIQUE`, `CHECK tipo` |
| `estoque` | Saldo por produto/depósito | PK composta, 2 FKs, `CHECK quantidade >= 0` |
| `pedido` | Venda de um canal | FK → loja e canal, `UNIQUE(canal, numero_canal)`, `CHECK status`, `DEFAULT 'pendente'` |
| `item_pedido` | Itens do pedido | FK → pedido (CASCADE) e anuncio (RESTRICT), `CHECK quantidade > 0` |

- **Views:** `vw_estoque_total`, `vw_anuncios_abaixo_minimo`, `vw_faturamento_canal`
- **Trigger:** `trg_baixa_estoque` desconta o estoque do depósito próprio ao registrar um item de pedido
- **Ações referenciais:** `ON DELETE CASCADE` (item some com o pedido) e `ON DELETE RESTRICT` (não apaga canal/loja em uso)

Arquivos: `database/schema.sql` (DDL), `database/seed.sql` (DML, massa de dados), `database/consultas.sql` (DQL + testes de constraints).

## Funcionalidades
- **Login** com senha criptografada; perfis admin e operador (só admin exclui produto e cria usuários)
- **Painel:** faturamento, pedidos, alertas de preço abaixo do mínimo e estoque baixo, faturamento por canal e por mês, top 5 produtos
- **Produtos:** busca por nome/SKU; filtros por categoria, loja, canal, tipo, faixa de preço e estoque máximo; 6 ordenações; cadastro, edição e exclusão; detalhe com composição do kit, estoque por depósito e anúncios
- **Anúncios:** filtros por canal, status e "só abaixo do mínimo"; margem calculada com comissão do canal; alteração de preço/status
- **Pedidos:** filtros por canal, loja, status, UF e período; detalhe com itens; mudança de status; novo pedido (dispara o trigger de estoque)
- **Usuários (admin):** cadastro com e-mail único
- Erros de constraint do banco (UNIQUE, CHECK, FK, NOT NULL) aparecem na tela com mensagem clara

## Segurança
- Senhas armazenadas só como hash **bcrypt**
- Login gera **JWT**; todas as rotas `/api/*` (exceto login) exigem token
- Autorização por perfil (`admin` / `operador`)
- Credenciais e segredo ficam no **`.env`**, que está no `.gitignore` (há um `.env.example`)
- O frontend **nunca** acessa o banco: só chama a API
- Todas as consultas usam **parâmetros** (`?`), sem concatenar entrada do usuário (proteção contra SQL Injection); a ordenação usa lista fixa de colunas permitidas

## Como executar
Requisito: Node.js 18 ou superior.
```bash
git clone <url-do-repositorio>
cd hubvendas
npm install
cp .env.example .env        # e troque o JWT_SECRET
npm run db:init             # cria database/hubvendas.db com schema + dados
npm start                   # http://localhost:3000
```

### Usuários de teste (dados fictícios)
| E-mail | Senha | Perfil |
|---|---|---|
| admin@hubvendas.com | Admin@123 | admin |
| ana@hubvendas.com | Senha@123 | operador |

Para inspecionar o banco: abra `database/hubvendas.db` no **DB Browser for SQLite** ou rode `sqlite3 database/hubvendas.db` e use `database/consultas.sql`.

## Massa de dados
Toda fictícia, gerada por `database/gerar_seed.js` (determinístico) e salva em `seed.sql`. Nenhum dado pessoal real.

| Tabela | Registros |
|---|---|
| usuario | 4 |
| loja | 3 |
| canal | 6 |
| categoria | 6 |
| produto | 50 |
| kit_componente | 11 |
| anuncio | 156 |
| deposito | 3 |
| estoque | 77 |
| pedido | 180 |
| item_pedido | 316 |
| **Total** | **812** |
