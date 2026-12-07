# Projeto Braço Robótico: site com assistente de chat

Site da turma de Manufatura Digital do SENAI sobre o projeto do braço robótico, com um assistente de chat na própria página. O assistente responde dúvidas sobre chão de fábrica, segurança, Lean, qualidade, manutenção e Indústria 4.0.

O assistente pode usar dois provedores, escolhidos no `.env`:

- **Agente do Azure AI Foundry (padrão):** o agente publicado no Foundry tem as próprias instruções e a base de conhecimento da turma (file search).
- **Claude, da Anthropic (alternativo):** o servidor busca os trechos relevantes em `data/base-conhecimento.md` (RAG local) e envia ao Claude.

## Como funciona

```
Navegador (HTML + CSS + JS)          Servidor Node.js + Express                Provedor de IA
────────────────────────────         ─────────────────────────────             ──────────────
 pergunta  ── POST /api/chat ──▶  1. valida a pergunta e o histórico
                                  2. envia ao provedor escolhido      ──▶  agente Foundry
                                                                           (ou Claude + RAG local)
 resposta  ◀── streaming (SSE) ─  3. repassa o texto conforme é gerado ◀──
```

- **Segurança:** as chaves ficam só no servidor (`.env`). O navegador nunca as recebe. O servidor também limita o tamanho das perguntas e o número de perguntas por minuto de cada IP.
- **RAG local (modo Claude):** `lib/rag.js` divide o Markdown em blocos (um por título `##`) e os ordena por relevância com o algoritmo BM25, sem banco vetorial.

## Estrutura

```
.
├── server.js                 # Express: arquivos estáticos + rota /api/chat
├── lib/rag.js                # divisão em blocos e busca BM25 (modo Claude)
├── data/base-conhecimento.md # base de conhecimento da turma
├── public/
│   ├── index.html            # site do projeto, com o painel de chat
│   ├── images/               # fotos do site (veja "Imagens do site")
│   ├── css/chat.css          # estilo do chat
│   └── js/chat.js            # lógica do chat (Vanilla JS)
├── deploy/                   # arquivos e passo a passo do deploy na AWS
├── .env.example              # modelo de variáveis de ambiente
├── package.json
└── README.md
```

## Requisitos

- Node.js 18 ou mais recente (`node -v`)
- Um agente publicado no Azure AI Foundry **ou** uma conta na Anthropic com acesso à API

## 1. Baixar o projeto e instalar as dependências

```bash
git clone <URL-do-repositório>
cd <pasta-do-repositório>
npm install
```

## 2. Configurar as variáveis de ambiente

Copie o modelo e preencha os valores:

```bash
# Linux / macOS / Git Bash
cp .env.example .env
# Windows PowerShell
Copy-Item .env.example .env
```

> Nunca envie o arquivo `.env` para o GitHub. Ele já está no `.gitignore`.

### Agente do Azure AI Foundry (padrão)

Com `AI_PROVIDER=foundry`, o servidor envia a pergunta e o histórico ao agente e repassa a resposta em streaming.

| Variável | Padrão | Descrição |
|---|---|---|
| `AI_PROVIDER` | `foundry` | `foundry` ou `anthropic` |
| `FOUNDRY_ENDPOINT` | — | URL `.../agents/<agente>/endpoint/protocols/openai/responses`, sem `?api-version` |
| `FOUNDRY_API_KEY` | — | Chave do recurso Foundry (portal do Azure > recurso > Chaves e Ponto de Extremidade) |
| `FOUNDRY_API_VERSION` | `v1` | O Azure exige `?api-version=`; o servidor acrescenta sozinho |

### Claude + RAG local (`AI_PROVIDER=anthropic`)

| Variável | Padrão | Descrição |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Chave criada em <https://console.anthropic.com> (no seu computador, `ant auth login` dispensa a chave) |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Modelo usado pelo assistente |
| `RAG_TOP_K` | `6` | Quantos blocos da base enviar por pergunta |

### Geral

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta do servidor |
| `HOST` | `0.0.0.0` | Em produção, `127.0.0.1` (só o Nginx acessa o Node) |
| `TRUST_PROXY` | — | Em produção atrás do Nginx, `1` (limite de perguntas por visitante) |

## 3. Iniciar o servidor

```bash
npm start        # modo normal
npm run dev      # reinicia sozinho quando um arquivo muda
```

Abra <http://localhost:3000> e clique em **Pergunte ao assistente**, no canto inferior direito (ou em **Assistente**, no menu).

Para conferir se o servidor está no ar: <http://localhost:3000/api/health>

## Publicar na internet

O site precisa do servidor Node.js para o chat funcionar, porque é ele que guarda as chaves e conversa com o provedor de IA. Por isso, o GitHub Pages não serve: ele publica só arquivos estáticos.

O passo a passo para um servidor AWS (EC2 com Ubuntu, Nginx e systemd) está em [deploy/DEPLOY.md](deploy/DEPLOY.md). A pasta `deploy/` traz os arquivos prontos:

| Arquivo | Para quê |
|---|---|
| `deploy/DEPLOY.md` | Passo a passo do deploy |
| `deploy/braco-robotico.service` | Serviço systemd: mantém o site no ar e reinicia sozinho |
| `deploy/nginx-braco-robotico.conf` | Nginx como proxy reverso, com o streaming do chat liberado |
| `deploy/atualizar.sh` | Atualiza o código no servidor após um push no GitHub |

## Atualizar a base de conhecimento

- **Modo Foundry:** atualize os arquivos da base no próprio agente, no portal do Foundry.
- **Modo Claude:** edite `data/base-conhecimento.md` e reinicie o servidor. Formato de cada bloco:

```markdown
# Nome da seção

## Título do bloco
Domínio: ...
Palavras-chave: palavra1, palavra2
Fonte: ...

Texto do bloco.
```

O título e as palavras-chave pesam mais na busca. Por isso, palavras-chave boas melhoram as respostas.

## Imagens do site

As imagens ficam dentro do projeto, em `public/images/`, e o site as carrega de `/images/<arquivo>`. Assim elas não dependem de links externos, que podem expirar.

Enquanto um arquivo não existir, o site mostra no lugar um quadro "Imagem pendente" com o nome esperado. Para trocar uma imagem, salve a foto com exatamente o nome abaixo (prefira `.jpg`, com cerca de 1600 px de largura e até ~300 KB):

| Arquivo | Onde aparece |
|---|---|
| `braco-destaque.jpg` | Topo da página (figura principal) |
| `braco-vista-explodida.jpg` | Vista explodida do braço |
| `manufatura-cad-prototipagem.jpg` | Seção de manufatura digital |
| `galeria-modelagem-3d.jpg` | Galeria: Modelagem 3D |
| `galeria-pecas-fabricadas.jpg` | Galeria: Peças Fabricadas |
| `galeria-montagem.jpg` | Galeria: Processo de Montagem |
| `galeria-circuitos.jpg` | Galeria: Circuitos e Componentes (foto do painel eletrônico) |
| `galeria-testes-movimentacao.jpg` | Galeria: Testes de Movimentação |
| `galeria-braco-finalizado.jpg` | Galeria: Braço Robótico Finalizado (foto do braço em bancada) |
| `aplicacao-linhas-producao.jpg` | Aplicações: Linhas de Produção |
| `aplicacao-montagem.jpg` | Aplicações: Montagem de Componentes |
| `aplicacao-separacao.jpg` | Aplicações: Separação e Movimentação |
| `aplicacao-inspecao.jpg` | Aplicações: Inspeção Industrial |
| `aplicacao-automacao.jpg` | Aplicações: Automação de Processos |
| `etapa-01-planejamento.jpg` | Linha do Tempo, Etapa 01: célula com esteira e 3 braços (TCC, Fig. 2) |
| `etapa-02-modelagem-3d.jpg` | Linha do Tempo, Etapa 02: foto do esboço no SolidWorks (apresentação) |
| `etapa-03-desenhos-tecnicos.jpg` | Linha do Tempo, Etapa 03: desenho técnico do braço articulado (TCC, cap. 7) |
| `etapa-04-fabricacao.jpg` | Linha do Tempo, Etapa 04: foto da impressão 3D (apresentação) |
| `etapa-05-montagem.jpg` | Linha do Tempo, Etapa 05: vista numerada dos conjuntos (TCC, Fig. 4) |
| `etapa-06-programacao.jpg` | Linha do Tempo, Etapa 06: foto da programação (apresentação) |
| `etapa-07-testes.jpg` | Linha do Tempo, Etapa 07: simulação de movimento (TCC, Fig. 19) |
| `etapa-08-resultado.jpg` | Linha do Tempo, Etapa 08: foto do braço na célula (apresentação) |

Para usar outro nome ou formato (`.png`, `.webp`), altere o `src` correspondente em `public/index.html`.

## Problemas comuns

| Mensagem | Causa provável |
|---|---|
| "Servidor sem configuração do agente" | Falta `FOUNDRY_ENDPOINT` ou `FOUNDRY_API_KEY` no `.env` |
| "Chave do agente inválida ou sem permissão" | `FOUNDRY_API_KEY` errada ou regenerada no portal do Azure |
| "Agente não encontrado" | `FOUNDRY_ENDPOINT` com nome de projeto ou agente errado |
| "Credencial da API inválida" | (modo Claude) chave errada no `.env`, ou falta de `ant auth login` |
| "Limite de uso … atingido" | Muitas chamadas seguidas; aguarde |
| "Muitas perguntas em pouco tempo" | Limite do próprio servidor (20 por minuto por IP) |
| `EADDRINUSE` ao iniciar | A porta já está em uso; troque `PORT` no `.env` |
