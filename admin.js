/* amigolate — cozinha do organizador (tudo acontece neste navegador) */
(function () {
  'use strict';

  const A = window.Amigolate;
  const $ = (id) => document.getElementById(id);
  const CHAVE_LS = 'amigolate:cofre:v1';
  const INATIVO_MS = 10 * 60 * 1000;
  const MAX_PESSOAS = 200;

  let estado = null;   // dados do evento (só em memória enquanto o cofre está aberto)
  let chave = null;    // chave AES derivada da senha mestra
  let salt = null;
  let iter = 0;
  let filaSalvar = Promise.resolve();
  let relogioInativo = null;
  let tempoToast = null;

  const estadoVazio = () => ({ v: 1, titulo: 'Amigo oculto', info: '', evitarTrocas: true, pessoas: [], sorteio: null });

  /* ---------- ajudantes ---------- */

  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function aviso(id, texto, tipo) {
    const e = $(id);
    e.textContent = texto || '';
    e.className = 'aviso ' + (tipo || 'erro');
    e.hidden = !texto;
  }

  function toast(texto) {
    const t = $('toast');
    t.textContent = texto;
    t.hidden = false;
    clearTimeout(tempoToast);
    tempoToast = setTimeout(() => { t.hidden = true; }, 2400);
  }

  async function copiar(texto, ok) {
    try {
      await navigator.clipboard.writeText(texto);
      toast(ok);
    } catch (_) {
      const t = document.createElement('textarea');
      t.value = texto;
      t.className = 'fora';
      document.body.append(t);
      t.select();
      try { document.execCommand('copy'); toast(ok); } catch (e) { toast('Não consegui copiar. Copie manualmente.'); }
      t.remove();
    }
  }

  function baixar(nome, texto) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function botao(texto, classe, aoClicar) {
    const b = el('button', classe, texto);
    b.type = 'button';
    b.addEventListener('click', aoClicar);
    return b;
  }

  function tela(nome) {
    ['tela-criar', 'tela-destrancar', 'tela-restaurar', 'painel'].forEach((id) => { $(id).hidden = id !== nome; });
  }

  async function comBarra(idBarra, botaoEl, fn) {
    botaoEl.disabled = true;
    $(idBarra).hidden = false;
    try {
      await new Promise((ok) => setTimeout(ok, 60));
      return await fn();
    } finally {
      botaoEl.disabled = false;
      $(idBarra).hidden = true;
    }
  }

  /* ---------- armazenamento do cofre ---------- */

  function lerCofre() {
    try {
      const t = localStorage.getItem(CHAVE_LS);
      return t ? JSON.parse(t) : null;
    } catch (_) { return null; }
  }

  function gravarCofre(c) {
    try { localStorage.setItem(CHAVE_LS, JSON.stringify(c)); return true; } catch (_) { return false; }
  }

  function salvar() {
    filaSalvar = filaSalvar.then(async () => {
      if (!estado) return;
      const c = await A.trancar(estado, chave, salt, iter);
      $('aviso-ls').hidden = gravarCofre(c);
    }).catch((e) => console.error(e));
    return filaSalvar;
  }

  /* ---------- entrada / saída do cofre ---------- */

  function iniciar() {
    if (!A.suportado()) {
      $('aviso-suporte').hidden = false;
      tela('nenhuma');
      return;
    }
    tela(lerCofre() ? 'tela-destrancar' : 'tela-criar');
  }

  function entrar() {
    tela('painel');
    $('titulo').value = estado.titulo;
    $('info').value = estado.info;
    $('evitar').checked = estado.evitarTrocas;
    renderTudo();
    armarInatividade();
    window.scrollTo(0, 0);
  }

  function trancarTela() {
    estado = null; chave = null; salt = null;
    clearTimeout(relogioInativo);
    ['lista-pessoas', 'lista-codigos', 'lista-spoiler'].forEach((id) => { $(id).textContent = ''; });
    ['senha-mestra', 'senha-nova', 'senha-repete', 'senha-arquivo'].forEach((id) => { $(id).value = ''; });
    $('nome').value = ''; $('email').value = ''; $('dica').value = ''; $('lote').value = '';
    iniciar();
  }

  function armarInatividade() {
    clearTimeout(relogioInativo);
    if (!estado) return;
    relogioInativo = setTimeout(trancarTela, INATIVO_MS);
  }
  ['pointerdown', 'keydown', 'input'].forEach((ev) => document.addEventListener(ev, () => { if (estado) armarInatividade(); }));

  $('form-criar').addEventListener('submit', async (e) => {
    e.preventDefault();
    aviso('erro-criar', '');
    const s1 = $('senha-nova').value;
    const s2 = $('senha-repete').value;
    if (s1.length < 10) return aviso('erro-criar', 'A senha precisa ter pelo menos 10 caracteres.');
    if (s1 !== s2) return aviso('erro-criar', 'As duas senhas não são iguais.');
    await comBarra('derretendo-criar', e.submitter || e.target.querySelector('button[type=submit]'), async () => {
      const c = await A.novoCofre(s1);
      chave = c.chave; salt = c.salt; iter = c.iter;
      estado = estadoVazio();
      await salvar();
      $('senha-nova').value = ''; $('senha-repete').value = '';
      entrar();
    });
  });

  $('form-destrancar').addEventListener('submit', async (e) => {
    e.preventDefault();
    aviso('erro-destrancar', '');
    const cofre = lerCofre();
    if (!cofre) { iniciar(); return; }
    await comBarra('derretendo-destrancar', e.target.querySelector('button[type=submit]'), async () => {
      try {
        const r = await A.destrancar(cofre, $('senha-mestra').value);
        estado = r.estado; chave = r.chave; salt = r.salt; iter = r.iter;
        $('senha-mestra').value = '';
        entrar();
      } catch (_) {
        aviso('erro-destrancar', 'Senha errada. Tente de novo.');
      }
    });
  });

  document.querySelectorAll('.ir-restaurar').forEach((b) => b.addEventListener('click', () => tela('tela-restaurar')));
  $('voltar-restaurar').addEventListener('click', iniciar);

  $('form-restaurar').addEventListener('submit', async (e) => {
    e.preventDefault();
    aviso('erro-restaurar', '');
    const arq = $('arquivo-cofre').files[0];
    if (!arq) return aviso('erro-restaurar', 'Escolha o arquivo do cofre.');
    if (arq.size > 5 * 1024 * 1024) return aviso('erro-restaurar', 'Esse arquivo é grande demais para ser um cofre.');
    await comBarra('derretendo-restaurar', e.target.querySelector('button[type=submit]'), async () => {
      try {
        const cofre = JSON.parse(await arq.text());
        const r = await A.destrancar(cofre, $('senha-arquivo').value);
        estado = r.estado; chave = r.chave; salt = r.salt; iter = r.iter;
        gravarCofre(cofre);
        $('senha-arquivo').value = ''; $('arquivo-cofre').value = '';
        entrar();
        toast('Cofre restaurado!');
      } catch (_) {
        aviso('erro-restaurar', 'Não consegui abrir: arquivo inválido ou senha errada.');
      }
    });
  });

  $('trancar').addEventListener('click', trancarTela);

  /* ---------- passo 1: evento ---------- */

  $('titulo').addEventListener('input', (e) => { estado.titulo = e.target.value; salvar(); });
  $('info').addEventListener('input', (e) => { estado.info = e.target.value; salvar(); });
  $('evitar').addEventListener('change', (e) => { estado.evitarTrocas = e.target.checked; salvar(); });

  /* ---------- passo 2: pessoas ---------- */

  function adicionar(nome, email, dica) {
    nome = String(nome || '').trim().replace(/\s+/g, ' ');
    email = A.normalizarEmail(email);
    dica = String(dica || '').trim().replace(/\s+/g, ' ');
    if (!nome) return 'Faltou o nome.';
    if (nome.length > 50) return 'Nome longo demais (máx. 50 letras): ' + nome.slice(0, 20) + '…';
    if (!A.emailValido(email)) return 'E-mail inválido: ' + (email || '(vazio)');
    if (dica.length > 140) return 'Dica longa demais (máx. 140 letras) para ' + nome + '.';
    if (estado.pessoas.length >= MAX_PESSOAS) return 'Limite de ' + MAX_PESSOAS + ' pessoas.';
    if (estado.pessoas.some((p) => p.email === email)) return 'O e-mail ' + email + ' já está na turma.';
    if (estado.pessoas.some((p) => p.nome.toLowerCase() === nome.toLowerCase())) {
      return 'Já existe alguém chamado “' + nome + '”. Diferencie os nomes (ex.: “' + nome + ' S.”).';
    }
    estado.pessoas.push({ nome, email, dica });
    return null;
  }

  $('form-pessoa').addEventListener('submit', (e) => {
    e.preventDefault();
    const erro = adicionar($('nome').value, $('email').value, $('dica').value);
    if (erro) return aviso('erro-pessoa', erro);
    aviso('erro-pessoa', '');
    $('nome').value = ''; $('email').value = ''; $('dica').value = '';
    $('nome').focus();
    salvar();
    renderPessoas();
  });

  function lerLinha(linha) {
    const partes = linha.split(/[;,\t]/).map((s) => s.trim()).filter((s) => s !== '');
    const idx = partes.findIndex((s) => A.emailValido(A.normalizarEmail(s)));
    if (idx < 0) return { erro: 'sem e-mail válido' };
    const resto = partes.filter((_, i) => i !== idx);
    return { nome: resto[0] || '', email: partes[idx], dica: resto.slice(1).join(', ') };
  }

  $('btn-lote').addEventListener('click', () => {
    const linhas = $('lote').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) return aviso('erro-lote', 'Cole pelo menos uma linha.', 'atencao');
    let ok = 0;
    const erros = [];
    linhas.forEach((l, i) => {
      const r = lerLinha(l);
      const erro = r.erro ? r.erro : adicionar(r.nome, r.email, r.dica);
      if (erro) erros.push('Linha ' + (i + 1) + ': ' + erro); else ok += 1;
    });
    if (ok) { salvar(); renderPessoas(); }
    $('lote').value = erros.length ? linhas.filter((_, i) => erros.some((x) => x.startsWith('Linha ' + (i + 1) + ':'))).join('\n') : '';
    aviso('erro-lote',
      ok + ' adicionada(s).' + (erros.length ? ' Não entraram (continuam na caixa):\n' + erros.join('\n') : ''),
      erros.length ? 'atencao' : 'ok');
  });

  function renderPessoas() {
    const ul = $('lista-pessoas');
    ul.textContent = '';
    const bloqueado = !!estado.sorteio;
    estado.pessoas.forEach((p, i) => {
      const li = el('li', 'pessoa');
      const linha = el('div', 'linha');
      linha.append(el('strong', null, p.nome), el('span', 'email', p.email));
      li.append(linha);
      if (p.dica) li.append(el('span', 'dica-mini', '🎁 ' + p.dica));
      if (!bloqueado) {
        const acoes = el('div', 'acoes');
        const rem = botao('Remover', 'sec mini perigo', () => {
          estado.pessoas.splice(i, 1);
          salvar();
          renderPessoas();
        });
        rem.setAttribute('aria-label', 'Remover ' + p.nome);
        acoes.append(rem);
        li.append(acoes);
      }
      ul.append(li);
    });
    const n = estado.pessoas.length;
    $('contagem-pessoas').textContent = n === 0 ? 'Ninguém na turma ainda.' : n + (n === 1 ? ' pessoa na turma' : ' pessoas na turma') + (n < 3 ? ' (mínimo 3 para sortear)' : '');
  }

  /* ---------- passo 3: sorteio ---------- */

  $('btn-sortear').addEventListener('click', async () => {
    aviso('erro-sorteio', '');
    const n = estado.pessoas.length;
    if (n < 3) return aviso('erro-sorteio', 'Precisa de pelo menos 3 pessoas na turma.');
    if (!confirm('Sortear agora com ' + n + ' pessoas? Depois disso a turma fica travada (para mexer, é preciso refazer o sorteio).')) return;
    const btn = $('btn-sortear');
    btn.disabled = true;
    $('progresso').hidden = false;
    try {
      const pares = A.sortear(n, estado.evitarTrocas);
      const codigos = estado.pessoas.map(() => A.gerarCodigo());
      const itens = estado.pessoas.map((p, i) => {
        const amigo = estado.pessoas[pares[i]];
        return { email: p.email, codigo: codigos[i], conteudo: { de: p.nome, n: amigo.nome, d: amigo.dica || '' } };
      });
      const publico = await A.montarPublico({
        titulo: estado.titulo,
        info: estado.info,
        itens,
        aoProgresso: (k, t) => { $('progresso-texto').textContent = 'Trancando as barras… ' + k + ' de ' + t; },
      });
      estado.sorteio = { codigos, pares, publico };
      await salvar();
      renderTudo();
      toast('Sorteio feito! Agora entregue os códigos.');
      $('passo4').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      aviso('erro-sorteio', e && e.message ? e.message : 'Algo deu errado no sorteio.');
    } finally {
      btn.disabled = false;
      $('progresso').hidden = true;
    }
  });

  $('btn-refazer').addEventListener('click', async () => {
    if (!confirm('Refazer apaga o sorteio e os códigos atuais. Quem já recebeu código vai precisar de um novo. Continuar?')) return;
    estado.sorteio = null;
    await salvar();
    renderTudo();
  });

  /* ---------- passo 4: códigos ---------- */

  function enderecoDoSite() {
    return new URL('./', window.location.href).href;
  }

  function mensagemPara(p, codigo) {
    const linhas = [
      'Oi, ' + p.nome + '! 🍫',
      '',
      'O amigolate (nosso amigo oculto) já está aberto: ' + enderecoDoSite(),
      '',
      'Seu e-mail: ' + p.email,
      'Seu código secreto: ' + codigo,
      '',
      'Entre, raspe a barra de chocolate e descubra quem você tirou. Guarde o código só pra você — ele abre apenas a sua barra.',
    ];
    if (estado.info && estado.info.trim()) linhas.push('', estado.info.trim());
    return linhas.join('\n');
  }

  function renderCodigos() {
    const ul = $('lista-codigos');
    ul.textContent = '';
    estado.pessoas.forEach((p, i) => {
      const codigo = estado.sorteio.codigos[i];
      const li = el('li', 'pessoa');
      const linha = el('div', 'linha');
      linha.append(el('strong', null, p.nome), el('span', 'email', p.email));
      const acoes = el('div', 'acoes');
      acoes.append(
        botao('Copiar mensagem', 'sec mini', () => copiar(mensagemPara(p, codigo), 'Mensagem para ' + p.nome + ' copiada!')),
        botao('Copiar só o código', 'sec mini', () => copiar(codigo, 'Código copiado!'))
      );
      const mail = el('a', 'sec mini', 'Abrir no e-mail');
      mail.href = 'mailto:' + p.email + '?subject=' + encodeURIComponent('Seu código do amigolate 🍫') + '&body=' + encodeURIComponent(mensagemPara(p, codigo));
      acoes.append(mail);
      li.append(linha, el('code', 'codigo', codigo), acoes);
      ul.append(li);
    });
  }

  /* ---------- passo 5: publicar + spoiler ---------- */

  $('btn-dados').addEventListener('click', () => {
    baixar('dados.json', JSON.stringify(estado.sorteio.publico));
    toast('dados.json baixado!');
  });

  function esconderSpoiler() {
    $('lista-spoiler').textContent = '';
    $('lista-spoiler').hidden = true;
    $('btn-esconder-spoiler').hidden = true;
    $('btn-spoiler').hidden = false;
  }

  $('btn-spoiler').addEventListener('click', () => {
    if (!confirm('🚨 SPOILER!\n\nIsso mostra quem tirou quem — inclusive quem VOCÊ tirou. Se está participando, a surpresa acaba aqui.\n\nQuer mesmo ver?')) return;
    const ul = $('lista-spoiler');
    ul.textContent = '';
    estado.pessoas.forEach((p, i) => {
      ul.append(el('li', 'pessoa', p.nome + '  →  ' + estado.pessoas[estado.sorteio.pares[i]].nome));
    });
    ul.hidden = false;
    $('btn-esconder-spoiler').hidden = false;
    $('btn-spoiler').hidden = true;
  });
  $('btn-esconder-spoiler').addEventListener('click', esconderSpoiler);

  /* ---------- ferramentas ---------- */

  $('btn-backup').addEventListener('click', async () => {
    const c = await A.trancar(estado, chave, salt, iter);
    baixar('amigolate-cofre.json', JSON.stringify(c));
    toast('Backup baixado. Guarde longe do repositório!');
  });

  $('btn-apagar').addEventListener('click', () => {
    if (!confirm('Apagar TUDO deste navegador (turma, códigos e sorteio)? Sem backup, não tem volta.')) return;
    try { localStorage.removeItem(CHAVE_LS); } catch (_) { /* tudo bem */ }
    window.location.reload();
  });

  /* ---------- render geral ---------- */

  function renderTudo() {
    const sorteado = !!estado.sorteio;
    ['titulo', 'info', 'evitar', 'nome', 'email', 'dica', 'lote', 'btn-add', 'btn-lote'].forEach((id) => { $(id).disabled = sorteado; });
    renderPessoas();
    $('btn-sortear').hidden = sorteado;
    $('btn-refazer').hidden = !sorteado;
    $('passo4').hidden = !sorteado;
    $('passo5').hidden = !sorteado;
    esconderSpoiler();
    if (sorteado) renderCodigos(); else $('lista-codigos').textContent = '';
  }

  iniciar();
})();
