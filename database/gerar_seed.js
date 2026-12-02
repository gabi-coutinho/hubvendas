// Gera database/seed.sql com dados FICTÍCIOS e coerentes (sem dados pessoais reais).
// Uso: node database/gerar_seed.js
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

// gerador pseudoaleatório determinístico (mesma massa a cada execução)
let s = 20261202;
const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? v : `'${String(v).replace(/'/g, "''")}'`);
const out = ['-- Massa de dados fictícia gerada por gerar_seed.js', 'PRAGMA foreign_keys = ON;', 'BEGIN TRANSACTION;'];
const ins = (t, cols, rows) => rows.forEach((r) => out.push(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${r.map(q).join(',')});`));

// USUÁRIOS
const usuarios = [
  ['Administrador', 'admin@hubvendas.com', 'Admin@123', 'admin'],
  ['Ana Operadora', 'ana@hubvendas.com', 'Senha@123', 'operador'],
  ['Bruno Operador', 'bruno@hubvendas.com', 'Senha@123', 'operador'],
  ['Carla Gestora', 'carla@hubvendas.com', 'Senha@123', 'admin'],
];
ins('usuario', ['nome', 'email', 'senha_hash', 'perfil'], usuarios.map(([n, e, p, pf]) => [n, e, bcrypt.hashSync(p, 10), pf]));

// LOJAS (fictícias)
ins('loja', ['id_responsavel', 'razao_social', 'nome_fantasia', 'cnpj', 'cidade', 'uf'], [
  [1, 'Casa Organizada Comércio Ltda', 'Casa Organizada', '11222333000101', 'Americana', 'SP'],
  [4, 'Lar Prático Utilidades Ltda', 'Lar Prático', '44555666000102', 'Campinas', 'SP'],
  [4, 'Bem Viver Home Ltda', 'Bem Viver Home', '77888999000103', 'Limeira', 'SP'],
]);

// CANAIS
const canais = [
  ['Mercado Livre', 14, 6.75], ['Shopee', 20, 4], ['Amazon', 15, 0], ['Magalu', 16, 5],
  ['Shein', 16, 0], ['TikTok Shop', 12, 4],
];
ins('canal', ['nome', 'comissao_pct', 'tarifa_fixa'], canais);

// CATEGORIAS
const cats = [
  ['Organização', 'Sacos a vácuo, caixas e organizadores'], ['Cozinha', 'Utensílios e potes'],
  ['Banheiro', 'Acessórios de banheiro'], ['Lavanderia', 'Cestos, varais e prendedores'],
  ['Decoração', 'Itens decorativos'], ['Limpeza', 'Escovas, panos e rodos'],
];
ins('categoria', ['nome', 'descricao'], cats);

// PRODUTOS SIMPLES
const base = {
  1: ['Saco a Vácuo', 'Caixa Organizadora', 'Colmeia Organizadora', 'Cabide Veludo', 'Organizador de Gaveta'],
  2: ['Pote Hermético', 'Porta Tempero', 'Escorredor de Louça', 'Tábua de Corte', 'Garrafa Térmica'],
  3: ['Porta Escova', 'Saboneteira', 'Tapete Antiderrapante', 'Cesto de Banheiro'],
  4: ['Cesto de Roupa', 'Varal de Chão', 'Prendedor de Roupa'],
  5: ['Vaso Decorativo', 'Porta Retrato', 'Luminária LED'],
  6: ['Escova Multiuso', 'Pano Microfibra', 'Rodo Mágico'],
};
const variantes = ['P', 'M', 'G', 'Branco', 'Preto', 'Cinza'];
const produtos = []; // {id, loja, cat, sku, nome, custo, min, tipo}
let id = 0;
for (const [cat, nomes] of Object.entries(base)) {
  for (const nome of nomes) {
    const nv = int(1, 3);
    for (let v = 0; v < nv; v++) {
      id++;
      const custo = +(int(500, 6000) / 100).toFixed(2);
      produtos.push({ id, loja: int(1, 3), cat: +cat, sku: `${String(cat).padStart(2, '0')}-${String(1000 + id)}-${String(v + 1).padStart(2, '0')}`,
        nome: `${nome} ${variantes[v]}`, custo, min: +(custo * 1.6).toFixed(2), peso: int(80, 2500), tipo: 'simples' });
    }
  }
}
// KITS (compostos por produtos simples)
const kits = [];
const simples = [...produtos];
for (let k = 0; k < 8; k++) {
  const comp = simples[int(0, simples.length - 1)];
  const qtd = pick([2, 3, 4, 6]);
  id++;
  const custo = +(comp.custo * qtd).toFixed(2);
  produtos.push({ id, loja: comp.loja, cat: comp.cat, sku: `KIT-${comp.sku}-X${qtd}`, nome: `Kit ${qtd} ${comp.nome}`, custo,
    min: +(custo * 1.5).toFixed(2), peso: comp.peso * qtd, tipo: 'kit' });
  kits.push([id, comp.id, qtd]);
  if (k % 3 === 0) { // alguns kits mistos
    const c2 = simples.find((p) => p.cat === comp.cat && p.id !== comp.id) || simples[0];
    kits.push([id, c2.id, 1]);
  }
}
ins('produto', ['id_produto', 'id_loja', 'id_categoria', 'sku', 'nome', 'custo', 'preco_minimo', 'peso_g', 'tipo'],
  produtos.map((p) => [p.id, p.loja, p.cat, p.sku, p.nome, p.custo, p.min, p.peso, p.tipo]));
ins('kit_componente', ['id_kit', 'id_componente', 'quantidade'], kits);

// ANÚNCIOS: cada produto em 2 a 4 canais; alguns abaixo do preço mínimo (para a consulta de alerta)
const anuncios = [];
let aid = 0;
for (const p of produtos) {
  const chs = [1, 2, 3, 4, 5, 6].sort(() => rnd() - 0.5).slice(0, int(2, 4));
  for (const c of chs) {
    aid++;
    const fator = rnd() < 0.08 ? 0.9 + rnd() * 0.08 : 1.05 + rnd() * 0.5;
    const preco = +(p.min * fator).toFixed(2);
    const cod = c === 1 ? `MLB${3000000000 + aid * 137}` : c === 2 ? `SHP${20000000 + aid * 31}` : c === 3 ? `B0${(1000000 + aid * 97).toString(36).toUpperCase()}` : `${canais[c - 1][0].slice(0, 3).toUpperCase()}${100000 + aid}`;
    anuncios.push({ id: aid, prod: p.id, canal: c, cod, titulo: `${p.nome} - Casa e Organização`, preco, status: rnd() < 0.9 ? 'ativo' : 'pausado' });
  }
}
ins('anuncio', ['id_anuncio', 'id_produto', 'id_canal', 'codigo_canal', 'titulo', 'preco', 'status'],
  anuncios.map((a) => [a.id, a.prod, a.canal, a.cod, a.titulo, a.preco, a.status]));

// DEPÓSITOS e ESTOQUE
ins('deposito', ['nome', 'tipo'], [['Depósito Marketplace', 'proprio'], ['Full Mercado Livre', 'fulfillment'], ['Amazon FBA', 'fulfillment']]);
const est = [];
for (const p of produtos.filter((x) => x.tipo === 'simples')) {
  est.push([p.id, 1, int(0, 400)]);
  if (rnd() < 0.5) est.push([p.id, 2, int(0, 150)]);
  if (rnd() < 0.3) est.push([p.id, 3, int(0, 80)]);
}
ins('estoque', ['id_produto', 'id_deposito', 'quantidade'], est);

// PEDIDOS e ITENS (set/2026 a nov/2026)
const nomes = ['Mariana', 'Lucas', 'Fernanda', 'Rafael', 'Juliana', 'Pedro', 'Camila', 'Thiago', 'Beatriz', 'Gustavo', 'Larissa', 'Felipe', 'Patrícia', 'Rodrigo', 'Aline'];
const sobren = ['Silva', 'Souza', 'Oliveira', 'Pereira', 'Costa', 'Rodrigues', 'Almeida', 'Lima', 'Gomes', 'Ribeiro'];
const ufs = ['SP', 'SP', 'SP', 'RJ', 'MG', 'PR', 'SC', 'RS', 'BA', 'GO', 'PE', 'DF'];
const sts = ['entregue', 'entregue', 'entregue', 'enviado', 'faturado', 'pendente', 'cancelado'];
const peds = [], itens = [];
const ativos = anuncios.filter((a) => a.status === 'ativo');
for (let pid = 1; pid <= 180; pid++) {
  const a0 = pick(ativos);
  const loja = produtos.find((p) => p.id === a0.prod).loja;
  const d = new Date(2026, 8, 1); d.setDate(d.getDate() + int(0, 90));
  const data = `${d.toISOString().slice(0, 10)} ${String(int(7, 23)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00`;
  peds.push([pid, loja, a0.canal, `${a0.canal === 1 ? '2000' : 'P'}${8000000 + pid * 53}`, data,
    `${pick(nomes)} ${pick(sobren)}`, pick(ufs), pick(sts), +(rnd() < 0.4 ? 0 : int(990, 3990) / 100).toFixed(2)]);
  const doMesmo = ativos.filter((a) => a.canal === a0.canal && produtos.find((p) => p.id === a.prod).loja === loja);
  const usados = new Set();
  for (let i = 0, n = int(1, 3); i < n; i++) {
    const a = i === 0 ? a0 : pick(doMesmo);
    if (usados.has(a.id)) continue; usados.add(a.id);
    itens.push([pid, a.id, int(1, 4), a.preco]);
  }
}
ins('pedido', ['id_pedido', 'id_loja', 'id_canal', 'numero_canal', 'data_pedido', 'cliente_nome', 'cliente_uf', 'status', 'valor_frete'], peds);
ins('item_pedido', ['id_pedido', 'id_anuncio', 'quantidade', 'preco_unitario'], itens);

out.push('COMMIT;');
fs.writeFileSync(path.join(__dirname, 'seed.sql'), out.join('\n') + '\n');
console.log({ usuarios: 4, lojas: 3, canais: 6, categorias: 6, produtos: produtos.length, kit_componente: kits.length,
  anuncios: anuncios.length, depositos: 3, estoque: est.length, pedidos: peds.length, itens: itens.length,
  total: 4 + 3 + 6 + 6 + 3 + produtos.length + kits.length + anuncios.length + est.length + peds.length + itens.length });
