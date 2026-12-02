// HubVendas — frontend. Só conversa com a API (/api/...); nunca acessa o banco direto.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const brl = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let META = null;
let USER = null;

function toast(msg, tipo = 'ok') {
  const t = $('#toast'); t.textContent = msg; t.className = tipo;
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = ''), 4000);
}

async function api(url, opts = {}) {
  const token = sessionStorage.getItem('token');
  const r = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.includes('/login')) { sair(); throw new Error('Sessão expirada'); }
  if (!r.ok) throw new Error(data.erro || 'Erro');
  return data;
}
const qs = (form) => new URLSearchParams([...new FormData(form)].filter(([, v]) => v !== '')).toString();

// ---------- login ----------
$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: { email: f.get('email'), senha: f.get('senha') } });
    sessionStorage.setItem('token', r.token);
    sessionStorage.setItem('usuario', JSON.stringify(r.usuario));
    iniciar();
  } catch (err) { $('#login-erro').textContent = err.message; }
});
function sair() { sessionStorage.clear(); location.reload(); }
$('#sair').onclick = sair;

async function iniciar() {
  USER = JSON.parse(sessionStorage.getItem('usuario') || 'null');
  if (!USER) return;
  $('#tela-login').hidden = true; $('#tela-app').hidden = false;
  $('#nome-usuario').textContent = `${USER.nome} (${USER.perfil})`;
  $$('.so-admin').forEach((el) => (el.hidden = USER.perfil !== 'admin'));
  META = await api('/api/meta');
  $$('select[data-meta]').forEach((sel) => {
    const k = sel.dataset.meta;
    META[k].forEach((o) => sel.insertAdjacentHTML('beforeend', `<option value="${Object.values(o)[0]}">${esc(o.nome_fantasia || o.nome)}</option>`));
  });
  abrir('painel');
}

// ---------- navegação ----------
$$('.topo nav button').forEach((b) => (b.onclick = () => abrir(b.dataset.aba)));
function abrir(aba) {
  $$('.topo nav button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === aba));
  $$('.aba').forEach((a) => (a.hidden = a.id !== 'aba-' + aba));
  ({ painel: carregarPainel, produtos: carregarProdutos, anuncios: carregarAnuncios, pedidos: carregarPedidos, usuarios: carregarUsuarios })[aba]();
}

// ---------- painel ----------
async function carregarPainel() {
  const d = await api('/api/painel');
  const r = d.resumo;
  $('#kpis').innerHTML = [
    ['Faturamento', brl(r.faturamento)], ['Pedidos válidos', r.pedidos], ['Produtos ativos', r.produtos],
    ['Anúncios ativos', r.anuncios_ativos], ['Anúncios abaixo do mínimo', r.abaixo_minimo, 'alerta'], ['Produtos com estoque < 30', r.estoque_baixo, 'alerta'],
  ].map(([t, v, c]) => `<div class="kpi ${c || ''}"><span class="muted">${t}</span><b>${v}</b></div>`).join('');
  const barras = (rows, label, val) => { const max = Math.max(...rows.map((x) => x[val])); return rows.map((x) =>
    `<div class="barra"><span>${esc(x[label])}</span><i style="width:${(x[val] / max) * 60}%"></i><small>${brl(x[val])}</small></div>`).join(''); };
  $('#graf-canal').innerHTML = barras(d.porCanal, 'canal', 'faturamento');
  $('#graf-mes').innerHTML = barras(d.porMes, 'mes', 'faturamento');
  $('#tab-top').innerHTML = '<tr><th>SKU</th><th>Produto</th><th class="n">Unidades</th><th class="n">Faturamento</th></tr>' +
    d.topProdutos.map((p) => `<tr><td>${esc(p.sku)}</td><td>${esc(p.nome)}</td><td class="n">${p.unidades}</td><td class="n">${brl(p.faturamento)}</td></tr>`).join('');
}

// ---------- produtos ----------
$('#filtro-produtos').addEventListener('submit', (e) => { e.preventDefault(); carregarProdutos(); });
async function carregarProdutos() {
  const rows = await api('/api/produtos?' + qs($('#filtro-produtos')));
  $('#cont-produtos').textContent = `${rows.length} produto(s) encontrados`;
  $('#tab-produtos').innerHTML = '<tr><th>SKU</th><th>Produto</th><th>Categoria</th><th>Loja</th><th class="n">Custo</th><th class="n">Preço mín.</th><th class="n">Estoque</th><th class="n">Anúncios</th><th class="n">Vendidos</th><th></th></tr>' +
    rows.map((p) => `<tr><td>${esc(p.sku)}</td><td>${esc(p.nome)} ${p.tipo === 'kit' ? '<span class="tag kit">kit</span>' : ''}</td>
      <td>${esc(p.categoria)}</td><td>${esc(p.loja)}</td><td class="n">${brl(p.custo)}</td><td class="n">${brl(p.preco_minimo)}</td>
      <td class="n">${p.estoque_total}</td><td class="n">${p.qtd_anuncios}</td><td class="n">${p.unidades_vendidas}</td>
      <td><button class="mini" onclick="verProduto(${p.id_produto})">Ver</button> <button class="mini secundario" onclick="editarProduto(${p.id_produto})">Editar</button>
      ${USER.perfil === 'admin' ? `<button class="mini perigo" onclick="excluirProduto(${p.id_produto})">Excluir</button>` : ''}</td></tr>`).join('');
}

async function verProduto(id) {
  const p = await api('/api/produtos/' + id);
  modal(`<h3>${esc(p.sku)} — ${esc(p.nome)}</h3>
    <p class="muted">${esc(p.categoria)} · ${esc(p.loja)} · custo ${brl(p.custo)} · preço mínimo ${brl(p.preco_minimo)}</p>
    ${p.componentes.length ? `<h4>Composição do kit</h4><table><tr><th>SKU</th><th>Componente</th><th class="n">Qtd</th></tr>${p.componentes.map((c) => `<tr><td>${esc(c.sku)}</td><td>${esc(c.nome)}</td><td class="n">${c.quantidade}</td></tr>`).join('')}</table>` : ''}
    ${p.usado_em_kits.length ? `<h4>Usado nos kits</h4><table>${p.usado_em_kits.map((c) => `<tr><td>${esc(c.sku)}</td><td>${esc(c.nome)}</td><td class="n">${c.quantidade} un.</td></tr>`).join('')}</table>` : ''}
    <h4>Estoque por depósito</h4><table><tr><th>Depósito</th><th class="n">Qtd</th><th>Atualizado</th></tr>${p.estoque.map((e) => `<tr><td>${esc(e.deposito)}</td><td class="n">${e.quantidade}</td><td>${esc(e.atualizado_em)}</td></tr>`).join('') || '<tr><td colspan=3 class="muted">Sem estoque próprio (kit usa os componentes)</td></tr>'}</table>
    <h4>Anúncios</h4><table><tr><th>Canal</th><th>Código</th><th class="n">Preço</th><th>Status</th></tr>${p.anuncios.map((a) => `<tr><td>${esc(a.canal)}</td><td>${esc(a.codigo_canal)}</td><td class="n">${brl(a.preco)} ${a.preco < p.preco_minimo ? '<span class="tag abaixo">abaixo do mínimo</span>' : ''}</td><td><span class="tag ${a.status}">${a.status}</span></td></tr>`).join('')}</table>
    <div class="acoes" style="margin-top:12px"><button onclick="fecharModal()">Fechar</button></div>`);
}

function opts(lista, campoId, sel) { return lista.map((o) => `<option value="${o[campoId]}" ${o[campoId] == sel ? 'selected' : ''}>${esc(o.nome_fantasia || o.nome)}</option>`).join(''); }
async function editarProduto(id) {
  const p = id ? await api('/api/produtos/' + id) : { tipo: 'simples', ativo: 1 };
  modal(`<h3>${id ? 'Editar' : 'Novo'} produto</h3>
    <form id="form-produto">
      <label>SKU<input name="sku" value="${esc(p.sku)}" required></label>
      <label>Nome<input name="nome" value="${esc(p.nome)}" required></label>
      <label>Loja<select name="id_loja">${opts(META.lojas, 'id_loja', p.id_loja)}</select></label>
      <label>Categoria<select name="id_categoria">${opts(META.categorias, 'id_categoria', p.id_categoria)}</select></label>
      <label>Custo (R$)<input name="custo" type="number" step="0.01" value="${p.custo ?? ''}" required></label>
      <label>Preço mínimo (R$)<input name="preco_minimo" type="number" step="0.01" value="${p.preco_minimo ?? ''}" required></label>
      <label>Peso (g)<input name="peso_g" type="number" value="${p.peso_g ?? 0}"></label>
      ${id ? `<label>Ativo<select name="ativo"><option value="1" ${p.ativo ? 'selected' : ''}>Sim</option><option value="0" ${!p.ativo ? 'selected' : ''}>Não</option></select></label>`
           : '<label>Estoque inicial (Depósito Marketplace)<input name="estoque_inicial" type="number" value="0"></label>'}
      <p class="muted" style="grid-column:1/-1">O banco valida: SKU único, custo &gt; 0 e preço mínimo ≥ custo.</p>
      <div class="acoes"><button type="button" class="link" onclick="fecharModal()">Cancelar</button><button type="submit">Salvar</button></div>
    </form>`);
  $('#form-produto').onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try {
      await api(id ? '/api/produtos/' + id : '/api/produtos', { method: id ? 'PUT' : 'POST', body });
      toast('Produto salvo no banco'); fecharModal(); carregarProdutos();
    } catch (err) { toast(err.message, 'err'); }
  };
}
$('#novo-produto').onclick = () => editarProduto(null);
async function excluirProduto(id) {
  if (!confirm('Excluir este produto?')) return;
  try { await api('/api/produtos/' + id, { method: 'DELETE' }); toast('Produto excluído'); carregarProdutos(); }
  catch (err) { toast(err.message, 'err'); }
}

// ---------- anúncios ----------
$('#filtro-anuncios').addEventListener('submit', (e) => { e.preventDefault(); carregarAnuncios(); });
async function carregarAnuncios() {
  const rows = await api('/api/anuncios?' + qs($('#filtro-anuncios')));
  $('#cont-anuncios').textContent = `${rows.length} anúncio(s)`;
  $('#tab-anuncios').innerHTML = '<tr><th>Canal</th><th>Código</th><th>SKU</th><th>Título</th><th class="n">Custo</th><th class="n">Mínimo</th><th class="n">Preço</th><th class="n">Margem</th><th>Status</th><th></th></tr>' +
    rows.map((a) => `<tr><td>${esc(a.canal)}</td><td>${esc(a.codigo_canal)}</td><td>${esc(a.sku)}</td><td>${esc(a.titulo)}</td>
      <td class="n">${brl(a.custo)}</td><td class="n">${brl(a.preco_minimo)}</td>
      <td class="n">${brl(a.preco)} ${a.preco < a.preco_minimo ? '<span class="tag abaixo">abaixo</span>' : ''}</td>
      <td class="n">${a.margem_pct}%</td><td><span class="tag ${a.status}">${a.status}</span></td>
      <td><button class="mini" onclick="editarPreco(${a.id_anuncio}, ${a.preco}, '${a.status}')">Alterar</button></td></tr>`).join('');
}
function editarPreco(id, preco, status) {
  modal(`<h3>Alterar anúncio #${id}</h3><form id="form-preco">
    <label>Preço (R$)<input name="preco" type="number" step="0.01" value="${preco}"></label>
    <label>Status<select name="status">${['ativo', 'pausado', 'encerrado'].map((s) => `<option ${s === status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <div class="acoes"><button type="button" class="link" onclick="fecharModal()">Cancelar</button><button type="submit">Salvar</button></div></form>`);
  $('#form-preco').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await api('/api/anuncios/' + id, { method: 'PATCH', body: { preco: +f.preco, status: f.status } }); toast('Anúncio atualizado'); fecharModal(); carregarAnuncios(); }
    catch (err) { toast(err.message, 'err'); }
  };
}

// ---------- pedidos ----------
$('#filtro-pedidos').addEventListener('submit', (e) => { e.preventDefault(); carregarPedidos(); });
async function carregarPedidos() {
  const rows = await api('/api/pedidos?' + qs($('#filtro-pedidos')));
  const tot = rows.filter((p) => p.status !== 'cancelado').reduce((s, p) => s + (p.total || 0), 0);
  $('#cont-pedidos').textContent = `${rows.length} pedido(s) · faturamento (sem cancelados): ${brl(tot)}`;
  $('#tab-pedidos').innerHTML = '<tr><th>#</th><th>Nº canal</th><th>Data</th><th>Canal</th><th>Loja</th><th>Cliente</th><th>UF</th><th class="n">Itens</th><th class="n">Total</th><th>Status</th><th></th></tr>' +
    rows.map((p) => `<tr><td>${p.id_pedido}</td><td>${esc(p.numero_canal)}</td><td>${esc(p.data_pedido.slice(0, 16))}</td><td>${esc(p.canal)}</td><td>${esc(p.loja)}</td>
      <td>${esc(p.cliente_nome)}</td><td>${p.cliente_uf}</td><td class="n">${p.itens}</td><td class="n">${brl(p.total)}</td>
      <td><span class="tag ${p.status}">${p.status}</span></td><td><button class="mini" onclick="verPedido(${p.id_pedido})">Ver</button></td></tr>`).join('');
}
async function verPedido(id) {
  const p = await api('/api/pedidos/' + id);
  modal(`<h3>Pedido ${esc(p.numero_canal)} — ${esc(p.canal)}</h3>
    <p class="muted">${esc(p.loja)} · ${esc(p.data_pedido)} · ${esc(p.cliente_nome)} (${p.cliente_uf}) · frete ${brl(p.valor_frete)}</p>
    <table><tr><th>SKU</th><th>Anúncio</th><th class="n">Qtd</th><th class="n">Unitário</th><th class="n">Subtotal</th></tr>
    ${p.itens.map((i) => `<tr><td>${esc(i.sku)}</td><td>${esc(i.titulo)}</td><td class="n">${i.quantidade}</td><td class="n">${brl(i.preco_unitario)}</td><td class="n">${brl(i.quantidade * i.preco_unitario)}</td></tr>`).join('')}</table>
    <form id="form-status" style="margin-top:12px"><label>Status<select name="status">${['pendente', 'faturado', 'enviado', 'entregue', 'cancelado'].map((s) => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <div class="acoes"><button type="button" class="link" onclick="fecharModal()">Fechar</button><button type="submit">Atualizar status</button></div></form>`);
  $('#form-status').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/pedidos/' + id, { method: 'PATCH', body: { status: e.target.status.value } }); toast('Status atualizado no banco'); fecharModal(); carregarPedidos(); }
    catch (err) { toast(err.message, 'err'); }
  };
}
$('#novo-pedido').onclick = async () => {
  modal(`<h3>Novo pedido</h3><form id="form-pedido">
    <label>Canal<select name="id_canal" id="np-canal">${opts(META.canais, 'id_canal')}</select></label>
    <label>Nº do pedido no canal<input name="numero_canal" required></label>
    <label>Cliente (fictício)<input name="cliente_nome" required></label>
    <label>UF<input name="cliente_uf" maxlength="2" required></label>
    <label style="grid-column:1/-1">Anúncio<select name="id_anuncio" id="np-anuncio"></select></label>
    <label>Quantidade<input name="quantidade" type="number" value="1" min="1"></label>
    <label>Frete (R$)<input name="valor_frete" type="number" step="0.01" value="0"></label>
    <p class="muted" style="grid-column:1/-1">Ao salvar, o trigger <b>trg_baixa_estoque</b> desconta o estoque do Depósito Marketplace.</p>
    <div class="acoes"><button type="button" class="link" onclick="fecharModal()">Cancelar</button><button type="submit">Registrar</button></div></form>`);
  const carregarAnunciosCanal = async () => {
    const rows = await api('/api/anuncios?status=ativo&canal=' + $('#np-canal').value);
    $('#np-anuncio').innerHTML = rows.map((a) => `<option value="${a.id_anuncio}">${esc(a.sku)} — ${esc(a.titulo)} (${brl(a.preco)})</option>`).join('');
  };
  $('#np-canal').onchange = carregarAnunciosCanal; await carregarAnunciosCanal();
  $('#form-pedido').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      await api('/api/pedidos', { method: 'POST', body: { ...f, itens: [{ id_anuncio: +f.id_anuncio, quantidade: +f.quantidade }] } });
      toast('Pedido gravado e estoque baixado'); fecharModal(); carregarPedidos();
    } catch (err) { toast(err.message, 'err'); }
  };
};

// ---------- usuários ----------
async function carregarUsuarios() {
  const rows = await api('/api/usuarios');
  $('#tab-usuarios').innerHTML = '<tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Criado em</th></tr>' +
    rows.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${u.perfil}</td><td>${esc(u.criado_em)}</td></tr>`).join('');
}
$('#form-usuario').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await api('/api/usuarios', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); toast('Usuário criado'); e.target.reset(); carregarUsuarios(); }
  catch (err) { toast(err.message, 'err'); }
});

// ---------- modal ----------
function modal(html) { $('#modal-corpo').innerHTML = html; $('#modal').showModal(); }
function fecharModal() { $('#modal').close(); }

iniciar();
