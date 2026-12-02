-- =====================================================================
-- HubVendas — Consultas de teste (DQL) e testes de integridade
-- Rodar em: sqlite3 database/hubvendas.db   (depois: PRAGMA foreign_keys = ON;)
-- =====================================================================
PRAGMA foreign_keys = ON;

-- 1) Estrutura: tabelas, PKs e FKs
SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';
PRAGMA foreign_key_list(produto);
PRAGMA foreign_key_list(anuncio);
PRAGMA foreign_key_list(item_pedido);
PRAGMA foreign_key_check;           -- deve voltar vazio (nenhuma FK órfã)

-- 2) Produtos por categoria e faixa de preço, ordenados por preço
SELECT p.sku, p.nome, c.nome AS categoria, p.preco_minimo
FROM produto p JOIN categoria c ON c.id_categoria = p.id_categoria
WHERE c.nome = 'Organização' AND p.preco_minimo BETWEEN 30 AND 80
ORDER BY p.preco_minimo DESC;

-- 3) Produtos com estoque baixo (soma de todos os depósitos)
SELECT * FROM vw_estoque_total WHERE estoque_total < 30 ORDER BY estoque_total;

-- 4) Estoque por depósito (JOIN de 3 tabelas)
SELECT p.sku, d.nome AS deposito, e.quantidade
FROM estoque e JOIN produto p ON p.id_produto = e.id_produto JOIN deposito d ON d.id_deposito = e.id_deposito
ORDER BY p.sku, d.id_deposito;

-- 5) Composição dos kits (auto-relacionamento de produto)
SELECT k.sku AS kit, c.sku AS componente, c.nome, kc.quantidade
FROM kit_componente kc
JOIN produto k ON k.id_produto = kc.id_kit
JOIN produto c ON c.id_produto = kc.id_componente;

-- 6) Anúncios vendidos ABAIXO do preço mínimo (alerta de prejuízo)
SELECT * FROM vw_anuncios_abaixo_minimo ORDER BY diferenca DESC;

-- 7) Margem de cada anúncio descontando comissão e tarifa do canal
SELECT c.nome AS canal, p.sku, a.preco, p.custo,
       ROUND(a.preco - a.preco * c.comissao_pct / 100 - c.tarifa_fixa - p.custo, 2) AS lucro_unit
FROM anuncio a JOIN produto p ON p.id_produto = a.id_produto JOIN canal c ON c.id_canal = a.id_canal
ORDER BY lucro_unit ASC LIMIT 10;

-- 8) Faturamento e comissão por canal (view)
SELECT * FROM vw_faturamento_canal ORDER BY faturamento DESC;

-- 9) Faturamento por mês e canal (GROUP BY duplo)
SELECT strftime('%Y-%m', pe.data_pedido) AS mes, c.nome AS canal,
       ROUND(SUM(ip.quantidade * ip.preco_unitario), 2) AS faturamento
FROM pedido pe JOIN item_pedido ip ON ip.id_pedido = pe.id_pedido JOIN canal c ON c.id_canal = pe.id_canal
WHERE pe.status <> 'cancelado'
GROUP BY mes, c.nome ORDER BY mes, faturamento DESC;

-- 10) Top 5 produtos mais vendidos
SELECT p.sku, p.nome, SUM(ip.quantidade) AS unidades
FROM item_pedido ip JOIN anuncio a ON a.id_anuncio = ip.id_anuncio JOIN produto p ON p.id_produto = a.id_produto
JOIN pedido pe ON pe.id_pedido = ip.id_pedido
WHERE pe.status <> 'cancelado'
GROUP BY p.id_produto ORDER BY unidades DESC LIMIT 5;

-- 11) Pedidos por UF e status
SELECT cliente_uf, status, COUNT(*) AS qtd FROM pedido GROUP BY cliente_uf, status ORDER BY qtd DESC;

-- 12) Ticket médio por loja (subconsulta)
SELECT l.nome_fantasia, ROUND(AVG(t.total), 2) AS ticket_medio
FROM (SELECT pe.id_pedido, pe.id_loja, SUM(ip.quantidade * ip.preco_unitario) AS total
      FROM pedido pe JOIN item_pedido ip ON ip.id_pedido = pe.id_pedido GROUP BY pe.id_pedido) t
JOIN loja l ON l.id_loja = t.id_loja GROUP BY l.id_loja;

-- 13) Produtos que NÃO estão anunciados na Shopee
SELECT sku, nome FROM produto p
WHERE NOT EXISTS (SELECT 1 FROM anuncio a JOIN canal c ON c.id_canal = a.id_canal
                  WHERE a.id_produto = p.id_produto AND c.nome = 'Shopee');

-- =====================================================================
-- TESTES DE CONSTRAINTS (cada um DEVE dar erro)
-- =====================================================================
-- UNIQUE: e-mail de login repetido
-- INSERT INTO usuario (nome, email, senha_hash) VALUES ('X', 'admin@hubvendas.com', 'x');
-- CHECK: preço mínimo menor que o custo
-- INSERT INTO produto (id_loja, id_categoria, sku, nome, custo, preco_minimo) VALUES (1, 1, 'T-1', 'X', 50, 10);
-- FOREIGN KEY: loja inexistente
-- INSERT INTO produto (id_loja, id_categoria, sku, nome, custo, preco_minimo) VALUES (999, 1, 'T-2', 'X', 10, 20);
-- FOREIGN KEY (RESTRICT): excluir canal que tem anúncios
-- DELETE FROM canal WHERE id_canal = 1;
-- UNIQUE composta: mesmo produto anunciado 2x no mesmo canal
-- INSERT INTO anuncio (id_produto, id_canal, codigo_canal, titulo, preco) SELECT id_produto, id_canal, 'NOVO', 'x', 10 FROM anuncio LIMIT 1;
-- CHECK: status inválido
-- UPDATE pedido SET status = 'perdido' WHERE id_pedido = 1;
-- NOT NULL: produto sem nome
-- INSERT INTO produto (id_loja, id_categoria, sku, custo, preco_minimo) VALUES (1, 1, 'T-3', 10, 20);
