/*
 * amigolate — núcleo do sorteio e do cofre.
 * Sem dependências, sem rede, sem rastreadores. Roda no navegador e no Node (testes).
 *
 * Como o segredo é protegido (resumo):
 *  1. Cada participante recebe um código aleatório de 60 bits (12 símbolos).
 *  2. De "e-mail + código" sai uma chave mestra via PBKDF2-SHA256 (600 mil voltas).
 *  3. Da chave mestra saem duas subchaves: um "id" (pra achar a sua linha) e uma chave AES-256.
 *  4. O nome do amigo é cifrado com AES-GCM e só o texto cifrado vai para o dados.json público.
 *  Sem o e-mail E o código certos não existe como abrir — nem lendo o código-fonte,
 *  nem o dados.json, nem o histórico do GitHub.
 */
(function (raiz) {
  'use strict';

  const ITERACOES = 600000;
  const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos, sem I O 0 1 (não confundem)
  const TAM_CODIGO = 12; // 12 x 5 bits = 60 bits de entropia
  const TAM_BLOCO = 384; // todo texto cifrado tem o mesmo tamanho: não vaza o tamanho do nome
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  /* ---------- utilidades ---------- */

  function suportado() {
    return !!(raiz.crypto && raiz.crypto.subtle && raiz.crypto.getRandomValues);
  }

  function paraB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function deB64(texto) {
    const s = atob(texto);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function paraHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function bytesAleatorios(n) {
    const b = new Uint8Array(n);
    raiz.crypto.getRandomValues(b);
    return b;
  }

  // inteiro em [0, max) sem viés (rejeição)
  function inteiroAleatorio(max) {
    const limite = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    let x;
    do {
      raiz.crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= limite);
    return x % max;
  }

  function normalizarEmail(e) {
    return String(e || '').normalize('NFKC').trim().toLowerCase();
  }

  function normalizarCodigo(c) {
    return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function formatarCodigo(c) {
    const limpo = normalizarCodigo(c).slice(0, TAM_CODIGO);
    return (limpo.match(/.{1,4}/g) || []).join('-');
  }

  function emailValido(e) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;
  }

  function gerarCodigo() {
    const b = bytesAleatorios(TAM_CODIGO);
    let s = '';
    for (let i = 0; i < TAM_CODIGO; i++) s += ALFABETO[b[i] & 31]; // 256 é múltiplo de 32: sem viés
    return s.match(/.{4}/g).join('-');
  }

  /* ---------- sorteio ---------- */

  // Devolve p, onde p[i] = índice de quem a pessoa i tirou.
  // Cada pessoa tira exatamente uma, cada uma é tirada exatamente uma vez, ninguém tira a si mesma.
  // Com evitarTrocas, também ninguém forma dupla direta (A tira B e B tira A).
  function sortear(n, evitarTrocas) {
    if (!Number.isInteger(n) || n < 3) throw new Error('São necessárias pelo menos 3 pessoas.');
    for (let tentativa = 0; tentativa < 200000; tentativa++) {
      const p = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const j = inteiroAleatorio(i + 1);
        const t = p[i]; p[i] = p[j]; p[j] = t;
      }
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        if (p[i] === i) ok = false;
        else if (evitarTrocas && p[p[i]] === i) ok = false;
      }
      if (ok) return p;
    }
    throw new Error('Não consegui sortear. Tente de novo.');
  }

  /* ---------- chaves por participante ---------- */

  function limitesIter(iter) {
    if (!Number.isInteger(iter) || iter < 100000 || iter > 5000000) throw new Error('Arquivo de dados inválido.');
    return iter;
  }

  async function derivarMestra(email, codigo, salt, iter) {
    const sub = raiz.crypto.subtle;
    const material = await sub.importKey(
      'raw',
      enc.encode(normalizarEmail(email) + '\u0000' + normalizarCodigo(codigo)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await sub.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: limitesIter(iter) }, material, 256);
    return new Uint8Array(bits);
  }

  async function subchave(mestra, rotulo) {
    const sub = raiz.crypto.subtle;
    const k = await sub.importKey('raw', mestra, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await sub.sign('HMAC', k, enc.encode(rotulo)));
  }

  async function idEChave(email, codigo, salt, iter) {
    const sub = raiz.crypto.subtle;
    const mestra = await derivarMestra(email, codigo, salt, iter);
    const id = paraHex(await subchave(mestra, 'amigolate/id/v1'));
    const bruta = await subchave(mestra, 'amigolate/chave/v1');
    const chave = await sub.importKey('raw', bruta, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { id, chave };
  }

  function embalar(obj) {
    const txt = enc.encode(JSON.stringify(obj));
    if (txt.length > TAM_BLOCO - 2) throw new Error('Nome + dica longos demais. Encurte um pouco.');
    const out = new Uint8Array(TAM_BLOCO);
    out[0] = txt.length >> 8;
    out[1] = txt.length & 255;
    out.set(txt, 2);
    return out;
  }

  function desembalar(bytes) {
    const n = (bytes[0] << 8) | bytes[1];
    return JSON.parse(dec.decode(bytes.slice(2, 2 + n)));
  }

  async function selarEntrada(email, codigo, salt, iter, conteudo) {
    const { id, chave } = await idEChave(email, codigo, salt, iter);
    const iv = bytesAleatorios(12);
    const ct = new Uint8Array(
      await raiz.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, chave, embalar(conteudo))
    );
    return { i: id, v: paraB64(iv), c: paraB64(ct) };
  }

  // itens: [{ email, codigo, conteudo: { de, n, d } }]  ->  objeto público (dados.json)
  async function montarPublico(opcoes) {
    const salt = bytesAleatorios(16);
    const entradas = [];
    for (let k = 0; k < opcoes.itens.length; k++) {
      const it = opcoes.itens[k];
      entradas.push(await selarEntrada(it.email, it.codigo, salt, ITERACOES, it.conteudo));
      if (opcoes.aoProgresso) opcoes.aoProgresso(k + 1, opcoes.itens.length);
    }
    entradas.sort((a, b) => (a.i < b.i ? -1 : a.i > b.i ? 1 : 0)); // ordem aleatória: não vaza a ordem do cadastro
    for (let i = 1; i < entradas.length; i++) {
      if (entradas[i].i === entradas[i - 1].i) throw new Error('Dois participantes com o mesmo e-mail e código.');
    }
    return {
      v: 1,
      titulo: opcoes.titulo || '',
      info: opcoes.info || '',
      iter: ITERACOES,
      salt: paraB64(salt),
      entradas,
    };
  }

  // Devolve { de, n, d } ou null (e-mail ou código errados — a mesma resposta para os dois).
  async function abrir(dados, email, codigo) {
    if (!dados || !Array.isArray(dados.entradas)) return null;
    const salt = deB64(dados.salt);
    const { id, chave } = await idEChave(email, codigo, salt, dados.iter);
    const e = dados.entradas.find((x) => x.i === id);
    if (!e) return null;
    try {
      const plano = await raiz.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: deB64(e.v), additionalData: enc.encode(id) },
        chave,
        deB64(e.c)
      );
      return desembalar(new Uint8Array(plano));
    } catch (_) {
      return null;
    }
  }

  /* ---------- cofre do organizador (senha mestra) ---------- */

  async function chaveDaSenha(senha, salt, iter) {
    const sub = raiz.crypto.subtle;
    const material = await sub.importKey('raw', enc.encode(String(senha)), 'PBKDF2', false, ['deriveKey']);
    return sub.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: limitesIter(iter) },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function novoCofre(senha) {
    const salt = bytesAleatorios(16);
    const chave = await chaveDaSenha(senha, salt, ITERACOES);
    return { chave, salt, iter: ITERACOES };
  }

  async function trancar(estado, chave, salt, iter) {
    const iv = bytesAleatorios(12);
    const ct = new Uint8Array(
      await raiz.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, enc.encode(JSON.stringify(estado)))
    );
    return { amigolateCofre: 1, iter, salt: paraB64(salt), v: paraB64(iv), c: paraB64(ct) };
  }

  // Lança erro se a senha estiver errada.
  async function destrancar(cofre, senha) {
    if (!cofre || cofre.amigolateCofre !== 1) throw new Error('Isso não parece um cofre do amigolate.');
    const salt = deB64(cofre.salt);
    const iter = limitesIter(cofre.iter);
    const chave = await chaveDaSenha(senha, salt, iter);
    const plano = await raiz.crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(cofre.v) }, chave, deB64(cofre.c));
    return { estado: JSON.parse(dec.decode(plano)), chave, salt, iter };
  }

  const API = {
    ITERACOES, TAM_CODIGO,
    suportado, gerarCodigo, formatarCodigo, normalizarEmail, normalizarCodigo, emailValido,
    sortear, montarPublico, abrir,
    novoCofre, trancar, destrancar,
    bytesAleatorios, paraB64, deB64,
  };

  raiz.Amigolate = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
