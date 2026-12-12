# amigolate 🍫

Amigo oculto estático para o GitHub Pages. Sem servidor, sem banco de dados, sem rastreadores.

## Colocar no ar (uma vez)

1. No GitHub, crie um repositório **público** (ex.: `amigolate`).
2. **Add file → Upload files** e envie todos os arquivos desta pasta:
   `index.html`, `admin.html`, `estilo.css`, `amigolate.js`, `index.js`, `admin.js`, `dados.json`.
3. **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main` / `(root)` → Save.
4. Em ~1 minuto o site abre em `https://SEU-USUARIO.github.io/amigolate/`.

## Rodar o amigo oculto

1. Abra `.../admin.html`, crie a senha mestra e preencha as etapas 1 a 3.
2. Clique em **Sortear**. Entregue a cada pessoa o e-mail + código (etapa 4).
3. Baixe o `dados.json` (etapa 5) e envie para o repositório, substituindo o antigo.
4. Teste com o seu próprio e-mail e código em `.../` (a página inicial).

## Regras de ouro

- **Nunca suba** o `amigolate-cofre.json` (backup) para o GitHub.
- Refazer o sorteio gera códigos novos: mande de novo para todos e publique o novo `dados.json`.
- Se esquecer a senha mestra, não há recuperação (é de propósito).

## Como o segredo é protegido

- O `dados.json` público só tem texto cifrado (AES-256-GCM). Sem nomes, sem e-mails.
- A chave sai de **e-mail + código** (12 símbolos aleatórios = 60 bits) por PBKDF2-SHA256 com 600 mil voltas.
  Um chute demora cerca de meio segundo no seu celular, e as combinações possíveis passam de 10^18.
- Todo texto cifrado tem o mesmo tamanho e a ordem das linhas é embaralhada, então não vaza nada pelo formato.
- A página não carrega nada de fora (política de segurança bloqueia scripts externos) e escreve os nomes como texto puro.
- O resultado aparece numa raspadinha e some sozinho em 90 segundos.

## Limite honesto

O organizador guarda os códigos de todos (para entregá-los). Quem tem o código e o e-mail de alguém consegue abrir a barra dessa pessoa — inclusive você, organizador. O botão de spoiler é só uma trava contra clique acidental, não uma barreira técnica.
