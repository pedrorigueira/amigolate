/* amigolate — tela dos participantes */
(function () {
  'use strict';

  const A = window.Amigolate;
  const $ = (id) => document.getElementById(id);
  const SEGUNDOS_PARA_DERRETER = 90;

  let dados = null;
  let relogio = null;
  let revelada = false;
  let raspando = false;
  let ultimo = null;
  let ultimoCheque = 0;

  function dizer(texto, tipo) {
    const m = $('mensagem');
    m.textContent = texto || '';
    m.className = 'aviso ' + (tipo || '');
    m.hidden = !texto;
  }

  /* ---------- carregar o sorteio publicado ---------- */

  async function carregar() {
    if (!A.suportado()) {
      dizer('Este navegador é antigo demais para o cofre do amigolate. Use um Chrome, Firefox, Safari ou Edge atualizado.', 'erro');
      $('entrada').hidden = true;
      return;
    }
    try {
      const r = await fetch('dados.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      dados = await r.json();
    } catch (_) {
      dizer('Não consegui buscar o sorteio agora. Atualize a página daqui a pouco.', 'erro');
      $('entrada').hidden = true;
      return;
    }
    if (!dados || !Array.isArray(dados.entradas) || dados.entradas.length === 0) {
      $('entrada').hidden = true;
      $('vazio').hidden = false;
      return;
    }
    if (dados.titulo || dados.info) {
      $('evento-titulo').textContent = dados.titulo || '';
      $('evento-info').textContent = dados.info || '';
      $('evento').hidden = false;
    }
  }

  /* ---------- formulário ---------- */

  $('codigo').addEventListener('input', (e) => {
    e.target.value = A.formatarCodigo(e.target.value);
  });

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    dizer('');
    const email = $('email').value;
    const codigo = $('codigo').value;
    if (!email.trim() || A.normalizarCodigo(codigo).length === 0) {
      dizer('Preencha o e-mail e o código.', 'atencao');
      return;
    }
    $('entrar').disabled = true;
    $('derretendo').hidden = false;
    try {
      // uma pausa curta para a barrinha aparecer antes do cálculo pesado
      await new Promise((ok) => setTimeout(ok, 60));
      const r = await A.abrir(dados, email, codigo);
      if (!r) {
        dizer('Hmm, esse e-mail e esse código não abriram nenhuma barra. Confira e tente de novo.', 'erro');
      } else {
        mostrar(r);
      }
    } catch (_) {
      dizer('Algo deu errado ao abrir a barra. Atualize a página e tente de novo.', 'erro');
    } finally {
      $('entrar').disabled = false;
      $('derretendo').hidden = true;
    }
  });

  /* ---------- resultado ---------- */

  function mostrar(r) {
    $('oi').textContent = r.de || 'amigo';
    $('amigo').textContent = r.n || '';
    $('dica').textContent = r.d ? '🎁 Dica de presente: ' + r.d : '';
    $('email').value = '';
    $('codigo').value = '';
    $('entrada').hidden = true;
    $('evento').hidden = true;
    $('resultado').hidden = false;
    $('contagem').hidden = true;
    $('ajuda-raspar').hidden = false;
    $('revelar').hidden = false;
    prepararFolha();
  }

  function esconder() {
    clearInterval(relogio);
    revelada = false;
    $('amigo').textContent = '';
    $('dica').textContent = '';
    $('oi').textContent = '';
    $('resultado').hidden = true;
    $('entrada').hidden = false;
    if (dados && (dados.titulo || dados.info)) $('evento').hidden = false;
    dizer('Barra guardada com segurança. 🍫', 'ok');
  }

  function iniciarContagem() {
    let resta = SEGUNDOS_PARA_DERRETER;
    const c = $('contagem');
    c.hidden = false;
    c.textContent = 'Esta barra derrete sozinha em ' + resta + 's';
    clearInterval(relogio);
    relogio = setInterval(() => {
      resta -= 1;
      c.textContent = 'Esta barra derrete sozinha em ' + resta + 's';
      if (resta <= 0) esconder();
    }, 1000);
  }

  function revelar() {
    if (revelada) return;
    revelada = true;
    $('raspadinha').classList.add('revelada');
    $('ajuda-raspar').hidden = true;
    $('revelar').hidden = true;
    iniciarContagem();
  }

  /* ---------- a folha de chocolate (raspadinha) ---------- */

  function prepararFolha() {
    const caixa = $('raspadinha');
    const cv = $('folha');
    caixa.classList.remove('revelada');
    revelada = false;
    const w = caixa.clientWidth;
    const h = caixa.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';

    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#8a5230');
    grad.addColorStop(0.5, '#5b2e18');
    grad.addColorStop(1, '#3a1c10');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    g.strokeStyle = 'rgba(255,255,255,.14)';
    g.lineWidth = 2;
    const q = 46;
    for (let x = q; x < w; x += q) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = q; y < h; y += q) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }

    g.fillStyle = 'rgba(255,255,255,.07)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.55, 0); g.lineTo(0, h * 0.9); g.closePath(); g.fill();

    g.fillStyle = 'rgba(251,240,222,.95)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'italic 800 26px Georgia, serif';
    g.fillText('raspe aqui', w / 2, h / 2 - 14);
    g.font = '34px sans-serif';
    g.fillText('🍫', w / 2, h / 2 + 26);
  }

  function raspar(e) {
    const cv = $('folha');
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const g = cv.getContext('2d');
    g.globalCompositeOperation = 'destination-out';
    g.strokeStyle = '#000'; // opaco: no destination-out quem manda é o alfa do traço
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 48;
    g.beginPath();
    g.moveTo(ultimo ? ultimo.x : x, ultimo ? ultimo.y : y);
    g.lineTo(x + 0.01, y);
    g.stroke();
    ultimo = { x, y };
    conferir(false);
  }

  function conferir(forcar) {
    const agora = performance.now();
    if (!forcar && agora - ultimoCheque < 250) return;
    ultimoCheque = agora;
    const cv = $('folha');
    const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let limpos = 0;
    let total = 0;
    for (let i = 3; i < px.length; i += 4 * 37) {
      total += 1;
      if (px[i] < 40) limpos += 1;
    }
    if (total && limpos / total > 0.45) revelar();
  }

  const cv = $('folha');
  cv.addEventListener('pointerdown', (e) => {
    raspando = true;
    ultimo = null;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* tudo bem */ }
    raspar(e);
  });
  cv.addEventListener('pointermove', (e) => { if (raspando) raspar(e); });
  const fimDoToque = () => { if (raspando) { raspando = false; ultimo = null; conferir(true); } };
  cv.addEventListener('pointerup', fimDoToque);
  cv.addEventListener('pointercancel', fimDoToque);

  $('revelar').addEventListener('click', revelar);
  $('esconder').addEventListener('click', esconder);

  carregar();
})();
