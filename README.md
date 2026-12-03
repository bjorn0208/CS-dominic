# CS · Assault 23 — Dominic Edition

Versão repaginada do FPS **CS - Assault 23**, com o mapa e a M4A1 originais
convertidos para Three.js, bots com navegação, rodadas, granadas, segunda arma,
efeitos, áudio procedural e **duelo online 1x1 por salas**.

O jogo roda em um único `index.html` (todos os assets embutidos) e o online usa
um pequeno servidor Node/WebSocket incluído no projeto.

---

## Jogar agora (solo)

```bash
npm install
npm start
```

Abra **http://localhost:8080** (ou o IP da máquina na rede local).

> Solo também funciona abrindo o `index.html` direto no navegador.
> O modo online **precisa** do servidor (`npm start`), pois usa WebSocket.

## Jogar online com um parceiro

1. Rode `npm start` e abra o jogo pelo endereço do servidor.
2. Clique em **Jogar online com parceiro**.
3. **Criar sala** → aparece um código de 4 letras, um QR Code e o link do convite.
4. Envie o link (ou o código) para o parceiro.
5. Quando os dois estiverem na sala, cada um clica em **COMEÇAR PARTIDA**.
6. Clique na tela para travar o mouse e entre no duelo.

Na mesma rede Wi-Fi, use o endereço `http://IP-DA-MAQUINA:8080`.
Fora da rede, use o túnel público:

```bash
npm run share
```

O script compila o jogo, sobe o servidor, cria um link público com Cloudflare
Tunnel e imprime o endereço para enviar ao parceiro. Ele também tenta o
`localhost.run` como alternativa caso o Cloudflare falhe.

### Servidor

- Porta padrão: `8080` (`PORT=3000 npm start` para trocar).
- `GET /health` → status do servidor, clientes e salas.
- WebSocket em `/ws`; salas de no máximo 2 jogadores.
- Códigos de sala: 4 caracteres (`A-Z`, `2-9`, sem letras ambíguas).
- Convite: `https://SEU-LINK/?sala=CODIGO` entra automaticamente na sala.
- Os dois jogadores precisam clicar em **COMEÇAR** (handshake de "pronto").

## Controles

### Computador

| Ação | Tecla |
| --- | --- |
| Mover | `W A S D` |
| Olhar | Mouse |
| Atirar | Clique esquerdo |
| Correr | `Shift` |
| Agachar | `Ctrl` ou `C` |
| Pular | `Espaço` |
| Recarregar | `R` |
| Granada | `G` |
| Trocar arma | `1` / `2` / `Q` / roda do mouse |
| Som | `M` |
| Pausar | `Esc` |

### Celular / tablet

- Lado esquerdo da tela: joystick de movimento (arraste para correr).
- Lado direito: arraste para mirar.
- Botões: **DISPARAR**, **R**, **HE**, **AGACHAR**, **ARMA** e **II** (pausa).
- Use o aparelho na horizontal.

## O que mudou

- **Visual**: HUD refeita, mira dinâmica, hitmarker, killfeed, banners de rodada,
  barra de vida, indicador de granadas, tela de fim com estatísticas e responsividade.
- **Armas**: M4A1 original com animações (idle/shoot/reload/draw), recuo, spread,
  dano por parte do corpo e **Glock 18** procedural como arma secundária.
- **Combate**: bots com A* sobre a navmesh do mapa, estados patrulha/busca/ataque,
  burst, strafe, linha de visão, flinch, vozes e dificuldade crescente por rodada.
- **Rodadas**: waves com bônus, munição/vida ao limpar a rodada, pickups de munição
  e vida que reaparecem.
- **Granadas**: física com quique, explosão com dano em área e efeitos.
- **Game feel**: áudio 100% procedural (tiros, recarga, passos, dor, explosão,
  hitmarker), flash de tiro, tracers, sangue, faíscas, decais, screen shake e
  balanço de câmera.
- **Correções**: arma não atravessa mais paredes (render em cena separada),
  iluminação da arma presa à câmera, pausa no online, dano no online, sincronização
  de tiro/explosão, avatares remotos, pickups visíveis e estado de vida/morte.
- **Online**: substituído o WebRTC/QR frágil do original por WebSocket relay com
  salas, heartbeat, rate limit, reconexão de UI e link/QR de convite.

## Estrutura

```
build.mjs                 gera o index.html único
server/server.mjs         HTTP + WebSocket (salas e relay)
scripts/share.sh          túnel público (Cloudflare / localhost.run)
src/template.html         HTML/CSS/HUD/lobby/telas
src/game/01-base.js       renderer, luzes, áudio, utilitários
src/game/02-world.js      mapa, navmesh, bots e IA
src/game/03-weapons.js    M4A1, pistola, tiros, efeitos, granadas
src/game/04-player.js     jogador, dano, rodadas, pickups, HUD
src/game/05-net.js        WebSocket, salas, avatar remoto
src/game/06-ui-loop.js    UI, controles, loop principal
src/assets/               M4A1, mapa e navmesh/vozes embutidos
vendor/                   three.js r128 e qrcodejs
```

Para editar o jogo, altere os arquivos em `src/` e rode:

```bash
npm run build
```

## Requisitos

- Node.js 18+ (testado com Node 24 no Termux/Android arm64).
- Navegador com WebGL.
- Para o túnel: `cloudflared` (o script baixa automaticamente) ou `ssh`.

## Dicas / problemas comuns

- **Online não conecta**: abra pelo `http://` do servidor, não pelo arquivo
  `index.html`; confirme que o servidor está de pé (`/health`).
- **Link público não abre**: aguarde alguns segundos após `npm run share` e
  verifique `.tools/tunnel.log`.
- **Celular dormindo derruba o servidor**: no Termux use
  `termux-wake-lock` antes de deixar o servidor rodando.
- **Sala cheia**: cada sala aceita 2 jogadores; crie outra sala.
- **Sem áudio**: clique/toque na tela uma vez (política de autoplay dos navegadores).

## Créditos

- Mapa, modelo/texturas da M4A1, navmesh e vozes: assets do HTML original fornecido.
- [Three.js](https://threejs.org/) r128 e [qrcodejs](https://github.com/davidshimjs/qrcodejs).
- Código do jogo, servidor e upgrades: esta versão Dominic Edition.

Licença MIT.
