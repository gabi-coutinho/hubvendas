// HubVendas — API (camada intermediária entre frontend e banco)
// FRONTEND -> BACKEND/API (este arquivo) -> BANCO (SQLite)
require('dotenv').config();
const path = require('path');
const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) { console.error('Defina JWT_SECRET no arquivo .env (veja .env.example)'); process.exit(1); }

const db = new Database(path.resolve(process.env.DB_PATH || path.join(__dirname, '..', 'database', 'hubvendas.db')), { fileMustExist: true });
db.pragma('foreign_keys = ON');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---------- helpers ----------
const ok = (res, data) => res.json(data);
function erroBanco(res, e) {
  // devolve mensagens de constraint de forma legível (útil na demonstração)
  const msg = String(e.message || e);
  let amigavel = 'Erro ao gravar no banco.';
  if (msg.includes('UNIQUE')) amigavel = 'Registro duplicado (violação de UNIQUE).';
  else if (msg.includes('FOREIGN KEY')) amigavel = 'Referência inválida ou registro em uso (violação de FOREIGN KEY).';
  else if (msg.includes('CHECK')) amigavel = 'Valor inválido (violação de CHECK).';
  else if (msg.includes('NOT NULL')) amigavel = 'Campo obrigatório não informado (violação de NOT NULL).';
  return res.status(400).json({ erro: amigavel, detalhe: msg });
}

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ erro: 'Não autenticado' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ erro: 'Sessão expirada ou inválida' }); }
}
const admin = (req, res, next) => (req.user.perfil === 'admin' ? next() : res.status(403).json({ erro: 'Apenas administradores' }));

// ---------- autenticação ----------
app.post('/api/auth/login', (req, res) => {
  const { email, senha } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: 'Informe e-mail e senha' });
  const u = db.prepare('SELECT * FROM usuario WHERE email = ? AND ativo = 1').get(String(email).trim().toLowerCase());
  if (!u || !bcrypt.compareSync(senha, u.senha_hash)) return res.status(401).json({ erro: 'E-mail ou senha inválidos' });
  const token = jwt.sign({ id: u.id_usuario, nome: u.nome, perfil: u.perfil }, JWT_SECRET, { expiresIn: '8h' });
  ok(res, { token, usuario: { id: u.id_usuario, nome: u.nome, email: u.email, perfil: u.perfil } });
});

app.get('/api/usuarios', auth, admin, (req, res) =>
  ok(res, db.prepare('SELECT id_usuario, nome, email, perfil, ativo, criado_em FROM usuario ORDER BY nome').all()));

app.post('/api/usuarios', auth, admin, (req, res) => {
  const { nome, email, senha, perfil } = req.body || {};
  if (!senha || senha.length < 6) return res.status(400).json({ erro: 'Senha deve ter ao menos 6 caracteres' });
  try {
    const r = db.prepare('INSERT INTO usuario (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)')
      .run(nome, String(email || '').trim().toLowerCase() || null, bcrypt.hashSync(senha, 10), perfil || 'operador');
    ok(res, { id: r.lastInsertRowid });
  } catch (e) { erroBanco(res, e); }
});

// ---------- cadastros auxiliares ----------
app.get('/api/meta', auth, (req, res) => ok(res, {
  lojas: db.prepare('SELECT id_loja, nome_fantasia FROM loja ORDER BY nome_fantasia').all(),
  canais: db.prepare('SELECT id_canal, nome, comissao_pct FROM canal ORDER BY nome').all(),
  categorias: db.prepare('SELECT id_categoria, nome FROM categoria ORDER BY nome').all(),
  depositos: db.prepare('SELECT id_deposito, nome, tipo FROM deposito ORDER BY id_deposito').all(),
}));

// ---------- produtos ----------
const ORDEM_PROD = { nome: 'p.nome', sku: 'p.sku', custo: 'p.custo', preco_minimo: 'p.preco_minimo', estoque: 'estoque_total', vendas: 'unidades_vendidas' };

app.get('/api/produtos', auth, (req, res) => {
  const { busca, categoria, loja, canal, tipo, precoMin, precoMax, estoqueMax, ordem = 'nome', dir = 'asc' } = req.query;
  const where = [], params = [];
  if (busca) { where.push('(p.nome LIKE ? OR p.sku LIKE ?)'); params.push(`%${busca}%`, `%${busca}%`); }
  if (categoria) { where.push('p.id_categoria = ?'); params.push(categoria); }
  if (loja) { where.push('p.id_loja = ?'); params.push(loja); }
  if (tipo) { where.push('p.tipo = ?'); params.push(tipo); }
  if (canal) { where.push('EXISTS (SELECT 1 FROM anuncio a WHERE a.id_produto = p.id_produto AND a.id_canal = ?)'); params.push(canal); }
  if (precoMin) { where.push('p.preco_minimo >= ?'); params.push(precoMin); }
  if (precoMax) { where.push('p.preco_minimo <= ?'); params.push(precoMax); }
  let having = '';
  if (estoqueMax !== undefined && estoqueMax !== '') { having = 'HAVING estoque_total <= ?'; }
  const col = ORDEM_PROD[ordem] || 'p.nome';
  const sql = `
    SELECT p.id_produto, p.sku, p.nome, p.tipo, p.custo, p.preco_minimo, p.ativo,
           c.nome AS categoria, l.nome_fantasia AS loja,
           (SELECT COALESCE(SUM(e.quantidade),0) FROM estoque e WHERE e.id_produto = p.id_produto) AS estoque_total,
           (SELECT COUNT(*) FROM anuncio a WHERE a.id_produto = p.id_produto) AS qtd_anuncios,
           (SELECT COALESCE(SUM(ip.quantidade),0) FROM item_pedido ip JOIN anuncio a ON a.id_anuncio = ip.id_anuncio
              JOIN pedido pe ON pe.id_pedido = ip.id_pedido WHERE a.id_produto = p.id_produto AND pe.status <> 'cancelado') AS unidades_vendidas
    FROM produto p
    JOIN categoria c ON c.id_categoria = p.id_categoria
    JOIN loja l      ON l.id_loja      = p.id_loja
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY p.id_produto ${having}
    ORDER BY ${col} ${dir === 'desc' ? 'DESC' : 'ASC'}`;
  if (having) params.push(estoqueMax);
  ok(res, db.prepare(sql).all(...params));
});

app.get('/api/produtos/:id', auth, (req, res) => {
  const p = db.prepare(`SELECT p.*, c.nome AS categoria, l.nome_fantasia AS loja FROM produto p
    JOIN categoria c ON c.id_categoria = p.id_categoria JOIN loja l ON l.id_loja = p.id_loja WHERE p.id_produto = ?`).get(req.params.id);
  if (!p) return res.status(404).json({ erro: 'Produto não encontrado' });
  p.anuncios = db.prepare(`SELECT a.*, c.nome AS canal FROM anuncio a JOIN canal c ON c.id_canal = a.id_canal WHERE a.id_produto = ? ORDER BY c.nome`).all(p.id_produto);
  p.estoque = db.prepare(`SELECT d.nome AS deposito, e.quantidade, e.atualizado_em FROM estoque e JOIN deposito d ON d.id_deposito = e.id_deposito WHERE e.id_produto = ?`).all(p.id_produto);
  p.componentes = db.prepare(`SELECT pc.sku, pc.nome, k.quantidade FROM kit_componente k JOIN produto pc ON pc.id_produto = k.id_componente WHERE k.id_kit = ?`).all(p.id_produto);
  p.usado_em_kits = db.prepare(`SELECT pk.sku, pk.nome, k.quantidade FROM kit_componente k JOIN produto pk ON pk.id_produto = k.id_kit WHERE k.id_componente = ?`).all(p.id_produto);
  ok(res, p);
});

app.post('/api/produtos', auth, (req, res) => {
  const b = req.body || {};
  try {
    const r = db.prepare(`INSERT INTO produto (id_loja, id_categoria, sku, nome, custo, preco_minimo, peso_g, tipo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(b.id_loja, b.id_categoria, b.sku || null, b.nome || null, b.custo, b.preco_minimo, b.peso_g || 0, b.tipo || 'simples');
    if (b.estoque_inicial) db.prepare('INSERT INTO estoque (id_produto, id_deposito, quantidade) VALUES (?, 1, ?)').run(r.lastInsertRowid, b.estoque_inicial);
    ok(res, { id: r.lastInsertRowid });
  } catch (e) { erroBanco(res, e); }
});

app.put('/api/produtos/:id', auth, (req, res) => {
  const b = req.body || {};
  try {
    const r = db.prepare(`UPDATE produto SET id_loja=?, id_categoria=?, sku=?, nome=?, custo=?, preco_minimo=?, peso_g=?, ativo=? WHERE id_produto=?`)
      .run(b.id_loja, b.id_categoria, b.sku, b.nome, b.custo, b.preco_minimo, b.peso_g || 0, b.ativo ?? 1, req.params.id);
    ok(res, { alterados: r.changes });
  } catch (e) { erroBanco(res, e); }
});

app.delete('/api/produtos/:id', auth, admin, (req, res) => {
  try { ok(res, { removidos: db.prepare('DELETE FROM produto WHERE id_produto = ?').run(req.params.id).changes }); }
  catch (e) { erroBanco(res, e); }
});

app.put('/api/estoque', auth, (req, res) => {
  const { id_produto, id_deposito, quantidade } = req.body || {};
  try {
    db.prepare(`INSERT INTO estoque (id_produto, id_deposito, quantidade) VALUES (?, ?, ?)
      ON CONFLICT(id_produto, id_deposito) DO UPDATE SET quantidade = excluded.quantidade, atualizado_em = datetime('now','localtime')`)
      .run(id_produto, id_deposito, quantidade);
    ok(res, { ok: true });
  } catch (e) { erroBanco(res, e); }
});

// ---------- anúncios ----------
app.get('/api/anuncios', auth, (req, res) => {
  const { canal, status, abaixoMinimo, busca, ordem = 'canal' } = req.query;
  const where = [], params = [];
  if (canal) { where.push('a.id_canal = ?'); params.push(canal); }
  if (status) { where.push('a.status = ?'); params.push(status); }
  if (abaixoMinimo === '1') where.push('a.preco < p.preco_minimo');
  if (busca) { where.push('(a.titulo LIKE ? OR p.sku LIKE ? OR a.codigo_canal LIKE ?)'); params.push(`%${busca}%`, `%${busca}%`, `%${busca}%`); }
  const ordens = { canal: 'c.nome, p.sku', preco: 'a.preco DESC', margem: 'margem_pct ASC' };
  ok(res, db.prepare(`
    SELECT a.id_anuncio, a.codigo_canal, a.titulo, a.preco, a.status, c.nome AS canal, c.comissao_pct, c.tarifa_fixa,
           p.sku, p.custo, p.preco_minimo,
           ROUND((a.preco - a.preco * c.comissao_pct/100 - c.tarifa_fixa - p.custo) / a.preco * 100, 1) AS margem_pct
    FROM anuncio a JOIN produto p ON p.id_produto = a.id_produto JOIN canal c ON c.id_canal = a.id_canal
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${ordens[ordem] || ordens.canal}`).all(...params));
});

app.patch('/api/anuncios/:id', auth, (req, res) => {
  const { preco, status } = req.body || {};
  try {
    const r = db.prepare('UPDATE anuncio SET preco = COALESCE(?, preco), status = COALESCE(?, status) WHERE id_anuncio = ?')
      .run(preco ?? null, status ?? null, req.params.id);
    ok(res, { alterados: r.changes });
  } catch (e) { erroBanco(res, e); }
});

// ---------- pedidos ----------
app.get('/api/pedidos', auth, (req, res) => {
  const { canal, status, loja, uf, de, ate, busca, ordem = 'data', dir = 'desc' } = req.query;
  const where = [], params = [];
  if (canal) { where.push('pe.id_canal = ?'); params.push(canal); }
  if (status) { where.push('pe.status = ?'); params.push(status); }
  if (loja) { where.push('pe.id_loja = ?'); params.push(loja); }
  if (uf) { where.push('pe.cliente_uf = ?'); params.push(uf); }
  if (de) { where.push('date(pe.data_pedido) >= date(?)'); params.push(de); }
  if (ate) { where.push('date(pe.data_pedido) <= date(?)'); params.push(ate); }
  if (busca) { where.push('(pe.numero_canal LIKE ? OR pe.cliente_nome LIKE ?)'); params.push(`%${busca}%`, `%${busca}%`); }
  const ordens = { data: 'pe.data_pedido', total: 'total', cliente: 'pe.cliente_nome' };
  ok(res, db.prepare(`
    SELECT pe.id_pedido, pe.numero_canal, pe.data_pedido, pe.cliente_nome, pe.cliente_uf, pe.status, pe.valor_frete,
           c.nome AS canal, l.nome_fantasia AS loja,
           COUNT(ip.id_item) AS itens, ROUND(SUM(ip.quantidade * ip.preco_unitario), 2) AS total
    FROM pedido pe JOIN canal c ON c.id_canal = pe.id_canal JOIN loja l ON l.id_loja = pe.id_loja
    LEFT JOIN item_pedido ip ON ip.id_pedido = pe.id_pedido
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY pe.id_pedido ORDER BY ${ordens[ordem] || ordens.data} ${dir === 'asc' ? 'ASC' : 'DESC'}`).all(...params));
});

app.get('/api/pedidos/:id', auth, (req, res) => {
  const pe = db.prepare(`SELECT pe.*, c.nome AS canal, l.nome_fantasia AS loja FROM pedido pe JOIN canal c ON c.id_canal = pe.id_canal
    JOIN loja l ON l.id_loja = pe.id_loja WHERE pe.id_pedido = ?`).get(req.params.id);
  if (!pe) return res.status(404).json({ erro: 'Pedido não encontrado' });
  pe.itens = db.prepare(`SELECT ip.*, a.titulo, a.codigo_canal, p.sku FROM item_pedido ip JOIN anuncio a ON a.id_anuncio = ip.id_anuncio
    JOIN produto p ON p.id_produto = a.id_produto WHERE ip.id_pedido = ?`).all(pe.id_pedido);
  ok(res, pe);
});

app.post('/api/pedidos', auth, (req, res) => {
  const { id_canal, numero_canal, cliente_nome, cliente_uf, valor_frete, itens } = req.body || {};
  if (!Array.isArray(itens) || !itens.length) return res.status(400).json({ erro: 'Informe ao menos um item' });
  const tx = db.transaction(() => {
    const a0 = db.prepare('SELECT p.id_loja FROM anuncio a JOIN produto p ON p.id_produto = a.id_produto WHERE a.id_anuncio = ? AND a.id_canal = ?').get(itens[0].id_anuncio, id_canal);
    if (!a0) throw new Error('FOREIGN KEY: anúncio não pertence ao canal informado');
    const r = db.prepare(`INSERT INTO pedido (id_loja, id_canal, numero_canal, data_pedido, cliente_nome, cliente_uf, valor_frete)
      VALUES (?, ?, ?, datetime('now','localtime'), ?, ?, ?)`).run(a0.id_loja, id_canal, numero_canal, cliente_nome, String(cliente_uf || '').toUpperCase(), valor_frete || 0);
    const insItem = db.prepare('INSERT INTO item_pedido (id_pedido, id_anuncio, quantidade, preco_unitario) VALUES (?, ?, ?, (SELECT preco FROM anuncio WHERE id_anuncio = ?))');
    for (const it of itens) insItem.run(r.lastInsertRowid, it.id_anuncio, it.quantidade, it.id_anuncio); // trigger baixa estoque
    return r.lastInsertRowid;
  });
  try { ok(res, { id: tx() }); } catch (e) { erroBanco(res, e); }
});

app.patch('/api/pedidos/:id', auth, (req, res) => {
  try { ok(res, { alterados: db.prepare('UPDATE pedido SET status = ? WHERE id_pedido = ?').run(req.body?.status, req.params.id).changes }); }
  catch (e) { erroBanco(res, e); }
});

// ---------- relatórios (painel) ----------
app.get('/api/painel', auth, (req, res) => ok(res, {
  resumo: db.prepare(`SELECT
      (SELECT COUNT(*) FROM produto WHERE ativo = 1) AS produtos,
      (SELECT COUNT(*) FROM anuncio WHERE status = 'ativo') AS anuncios_ativos,
      (SELECT COUNT(*) FROM pedido WHERE status <> 'cancelado') AS pedidos,
      (SELECT ROUND(SUM(ip.quantidade*ip.preco_unitario),2) FROM item_pedido ip JOIN pedido pe ON pe.id_pedido = ip.id_pedido WHERE pe.status <> 'cancelado') AS faturamento,
      (SELECT COUNT(*) FROM vw_anuncios_abaixo_minimo) AS abaixo_minimo,
      (SELECT COUNT(*) FROM vw_estoque_total v JOIN produto p ON p.id_produto = v.id_produto WHERE p.tipo = 'simples' AND v.estoque_total < 30) AS estoque_baixo`).get(),
  porCanal: db.prepare('SELECT * FROM vw_faturamento_canal ORDER BY faturamento DESC').all(),
  porMes: db.prepare(`SELECT strftime('%Y-%m', pe.data_pedido) AS mes, COUNT(DISTINCT pe.id_pedido) AS pedidos,
      ROUND(SUM(ip.quantidade*ip.preco_unitario),2) AS faturamento FROM pedido pe JOIN item_pedido ip ON ip.id_pedido = pe.id_pedido
      WHERE pe.status <> 'cancelado' GROUP BY mes ORDER BY mes`).all(),
  topProdutos: db.prepare(`SELECT p.sku, p.nome, SUM(ip.quantidade) AS unidades, ROUND(SUM(ip.quantidade*ip.preco_unitario),2) AS faturamento
      FROM item_pedido ip JOIN anuncio a ON a.id_anuncio = ip.id_anuncio JOIN produto p ON p.id_produto = a.id_produto
      JOIN pedido pe ON pe.id_pedido = ip.id_pedido WHERE pe.status <> 'cancelado'
      GROUP BY p.id_produto ORDER BY faturamento DESC LIMIT 5`).all(),
}));

app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));
app.listen(PORT, () => console.log(`HubVendas rodando em http://localhost:${PORT}`));
