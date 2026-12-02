-- =====================================================================
-- HubVendas — Gestão Multicanal para Marketplaces
-- Projeto Integrador · Laboratório de Banco de Dados · FATEC Americana
-- SGBD: SQLite 3  (FOREIGN KEY habilitada via PRAGMA foreign_keys = ON)
-- =====================================================================

PRAGMA foreign_keys = ON;

DROP VIEW  IF EXISTS vw_faturamento_canal;
DROP VIEW  IF EXISTS vw_anuncios_abaixo_minimo;
DROP VIEW  IF EXISTS vw_estoque_total;
DROP TABLE IF EXISTS item_pedido;
DROP TABLE IF EXISTS pedido;
DROP TABLE IF EXISTS estoque;
DROP TABLE IF EXISTS deposito;
DROP TABLE IF EXISTS anuncio;
DROP TABLE IF EXISTS kit_componente;
DROP TABLE IF EXISTS produto;
DROP TABLE IF EXISTS categoria;
DROP TABLE IF EXISTS canal;
DROP TABLE IF EXISTS loja;
DROP TABLE IF EXISTS usuario;

-- 1. USUÁRIO: quem acessa o sistema (login)
CREATE TABLE usuario (
    id_usuario   INTEGER PRIMARY KEY AUTOINCREMENT,
    nome         TEXT    NOT NULL,
    email        TEXT    NOT NULL UNIQUE,                 -- identificador de login
    senha_hash   TEXT    NOT NULL,                        -- bcrypt, nunca senha em texto
    perfil       TEXT    NOT NULL DEFAULT 'operador'
                 CHECK (perfil IN ('admin','operador')),
    ativo        INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1)),
    criado_em    TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

-- 2. LOJA: empresa vendedora (um usuário responsável pode ter várias lojas)
CREATE TABLE loja (
    id_loja         INTEGER PRIMARY KEY AUTOINCREMENT,
    id_responsavel  INTEGER NOT NULL,
    razao_social    TEXT    NOT NULL,
    nome_fantasia   TEXT    NOT NULL,
    cnpj            TEXT    NOT NULL UNIQUE CHECK (length(cnpj) = 14),
    cidade          TEXT    NOT NULL,
    uf              TEXT    NOT NULL CHECK (length(uf) = 2),
    FOREIGN KEY (id_responsavel) REFERENCES usuario(id_usuario)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

-- 3. CANAL: marketplace onde se vende (Mercado Livre, Shopee...)
CREATE TABLE canal (
    id_canal      INTEGER PRIMARY KEY AUTOINCREMENT,
    nome          TEXT    NOT NULL UNIQUE,
    comissao_pct  REAL    NOT NULL DEFAULT 12.0 CHECK (comissao_pct BETWEEN 0 AND 50),
    tarifa_fixa   REAL    NOT NULL DEFAULT 0    CHECK (tarifa_fixa >= 0),
    ativo         INTEGER NOT NULL DEFAULT 1    CHECK (ativo IN (0,1))
);

-- 4. CATEGORIA
CREATE TABLE categoria (
    id_categoria  INTEGER PRIMARY KEY AUTOINCREMENT,
    nome          TEXT NOT NULL UNIQUE,
    descricao     TEXT
);

-- 5. PRODUTO: item cadastrado (simples ou kit)
CREATE TABLE produto (
    id_produto    INTEGER PRIMARY KEY AUTOINCREMENT,
    id_loja       INTEGER NOT NULL,
    id_categoria  INTEGER NOT NULL,
    sku           TEXT    NOT NULL UNIQUE,
    nome          TEXT    NOT NULL,
    custo         REAL    NOT NULL CHECK (custo > 0),
    preco_minimo  REAL    NOT NULL,
    peso_g        INTEGER NOT NULL DEFAULT 0 CHECK (peso_g >= 0),
    tipo          TEXT    NOT NULL DEFAULT 'simples' CHECK (tipo IN ('simples','kit')),
    ativo         INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1)),
    CHECK (preco_minimo >= custo),
    FOREIGN KEY (id_loja)      REFERENCES loja(id_loja)           ON DELETE RESTRICT,
    FOREIGN KEY (id_categoria) REFERENCES categoria(id_categoria) ON DELETE RESTRICT
);

-- 6. KIT_COMPONENTE: auto-relacionamento N:N de produto (kit -> SKU pai)
CREATE TABLE kit_componente (
    id_kit         INTEGER NOT NULL,
    id_componente  INTEGER NOT NULL,
    quantidade     INTEGER NOT NULL CHECK (quantidade > 0),
    PRIMARY KEY (id_kit, id_componente),
    CHECK (id_kit <> id_componente),
    FOREIGN KEY (id_kit)        REFERENCES produto(id_produto) ON DELETE CASCADE,
    FOREIGN KEY (id_componente) REFERENCES produto(id_produto) ON DELETE RESTRICT
);

-- 7. ANÚNCIO: produto publicado em um canal, com preço próprio
CREATE TABLE anuncio (
    id_anuncio    INTEGER PRIMARY KEY AUTOINCREMENT,
    id_produto    INTEGER NOT NULL,
    id_canal      INTEGER NOT NULL,
    codigo_canal  TEXT    NOT NULL,               -- ex.: MLB123..., código Shopee
    titulo        TEXT    NOT NULL,
    preco         REAL    NOT NULL CHECK (preco > 0),
    status        TEXT    NOT NULL DEFAULT 'ativo'
                  CHECK (status IN ('ativo','pausado','encerrado')),
    UNIQUE (id_produto, id_canal),                -- 1 anúncio por produto/canal
    UNIQUE (id_canal, codigo_canal),
    FOREIGN KEY (id_produto) REFERENCES produto(id_produto) ON DELETE CASCADE,
    FOREIGN KEY (id_canal)   REFERENCES canal(id_canal)     ON DELETE RESTRICT
);

-- 8. DEPÓSITO: local físico/lógico de estoque (próprio, Full, FBA)
CREATE TABLE deposito (
    id_deposito  INTEGER PRIMARY KEY AUTOINCREMENT,
    nome         TEXT NOT NULL UNIQUE,
    tipo         TEXT NOT NULL DEFAULT 'proprio'
                 CHECK (tipo IN ('proprio','fulfillment'))
);

-- 9. ESTOQUE: saldo de cada produto em cada depósito
CREATE TABLE estoque (
    id_produto     INTEGER NOT NULL,
    id_deposito    INTEGER NOT NULL,
    quantidade     INTEGER NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
    atualizado_em  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (id_produto, id_deposito),
    FOREIGN KEY (id_produto)  REFERENCES produto(id_produto)   ON DELETE CASCADE,
    FOREIGN KEY (id_deposito) REFERENCES deposito(id_deposito) ON DELETE RESTRICT
);

-- 10. PEDIDO: venda recebida de um canal
CREATE TABLE pedido (
    id_pedido      INTEGER PRIMARY KEY AUTOINCREMENT,
    id_loja        INTEGER NOT NULL,
    id_canal       INTEGER NOT NULL,
    numero_canal   TEXT    NOT NULL,
    data_pedido    TEXT    NOT NULL,
    cliente_nome   TEXT    NOT NULL,              -- fictício
    cliente_uf     TEXT    NOT NULL CHECK (length(cliente_uf) = 2),
    status         TEXT    NOT NULL DEFAULT 'pendente'
                   CHECK (status IN ('pendente','faturado','enviado','entregue','cancelado')),
    valor_frete    REAL    NOT NULL DEFAULT 0 CHECK (valor_frete >= 0),
    UNIQUE (id_canal, numero_canal),
    FOREIGN KEY (id_loja)  REFERENCES loja(id_loja)   ON DELETE RESTRICT,
    FOREIGN KEY (id_canal) REFERENCES canal(id_canal) ON DELETE RESTRICT
);

-- 11. ITEM_PEDIDO: itens vendidos em cada pedido
CREATE TABLE item_pedido (
    id_item         INTEGER PRIMARY KEY AUTOINCREMENT,
    id_pedido       INTEGER NOT NULL,
    id_anuncio      INTEGER NOT NULL,
    quantidade      INTEGER NOT NULL CHECK (quantidade > 0),
    preco_unitario  REAL    NOT NULL CHECK (preco_unitario > 0),
    UNIQUE (id_pedido, id_anuncio),
    FOREIGN KEY (id_pedido)  REFERENCES pedido(id_pedido)   ON DELETE CASCADE,
    FOREIGN KEY (id_anuncio) REFERENCES anuncio(id_anuncio) ON DELETE RESTRICT
);

-- ÍNDICES para os filtros mais usados
CREATE INDEX idx_produto_categoria ON produto(id_categoria);
CREATE INDEX idx_produto_loja      ON produto(id_loja);
CREATE INDEX idx_anuncio_canal     ON anuncio(id_canal);
CREATE INDEX idx_pedido_data       ON pedido(data_pedido);
CREATE INDEX idx_pedido_canal      ON pedido(id_canal);
CREATE INDEX idx_item_anuncio      ON item_pedido(id_anuncio);

-- VIEWS (consultas prontas)
CREATE VIEW vw_estoque_total AS
SELECT p.id_produto, p.sku, p.nome, COALESCE(SUM(e.quantidade),0) AS estoque_total
FROM produto p LEFT JOIN estoque e ON e.id_produto = p.id_produto
GROUP BY p.id_produto;

CREATE VIEW vw_anuncios_abaixo_minimo AS
SELECT a.id_anuncio, c.nome AS canal, p.sku, a.titulo, a.preco, p.preco_minimo,
       ROUND(p.preco_minimo - a.preco, 2) AS diferenca
FROM anuncio a
JOIN produto p ON p.id_produto = a.id_produto
JOIN canal   c ON c.id_canal   = a.id_canal
WHERE a.preco < p.preco_minimo;

CREATE VIEW vw_faturamento_canal AS
SELECT c.nome AS canal,
       COUNT(DISTINCT pe.id_pedido)                       AS pedidos,
       SUM(ip.quantidade)                                 AS unidades,
       ROUND(SUM(ip.quantidade * ip.preco_unitario), 2)   AS faturamento,
       ROUND(SUM(ip.quantidade * ip.preco_unitario) * c.comissao_pct / 100, 2) AS comissao
FROM pedido pe
JOIN canal c        ON c.id_canal   = pe.id_canal
JOIN item_pedido ip ON ip.id_pedido = pe.id_pedido
WHERE pe.status <> 'cancelado'
GROUP BY c.id_canal;

-- TRIGGER: baixa de estoque ao inserir item (depósito próprio = 1)
CREATE TRIGGER trg_baixa_estoque
AFTER INSERT ON item_pedido
BEGIN
    UPDATE estoque
       SET quantidade = MAX(quantidade - NEW.quantidade, 0),
           atualizado_em = datetime('now','localtime')
     WHERE id_deposito = 1
       AND id_produto = (SELECT id_produto FROM anuncio WHERE id_anuncio = NEW.id_anuncio);
END;
