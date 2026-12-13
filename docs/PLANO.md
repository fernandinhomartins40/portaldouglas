# Portal Douglas — plano v0.1 (13/12/2026)

Documento vivo: vamos ajustando antes de implementar.

## 1. O que existe hoje (diagnóstico)

| Item | Achado |
|---|---|
| Portal atual | **www.portaldouglas.com.br**, "Portal Douglas Souza – Notícias da Região" |
| Plataforma | **Blogger (Google)**, não WordPress. Blog ID `7839786062889766588`, servidor GSE |
| Volume | **19.077 posts**, ~8 por dia (de 2 a 15) |
| Região | Palmital-PR e arredores: Laranjal, Pitanga, Guarapuava, Santa Maria do Oeste, Goioxim, Mato Rico, Cantagalo, Laranjeiras do Sul |
| O que mais sai (últimos 150) | Plantão Policial 31%, Palmital 18%, Geral 17%, **Informação publicitária 15%**, Região 13%, **Nota de falecimento 7%**, Política 6% |
| Categorias | 285 marcadores bagunçados e repetidos (Covid-19/Coronavírus, Vacina/Vacinas/Imunização, Prisão/Prisão e apreensão…) |
| Autor | Todos os posts saem como "Palmital" (sem autor real) |
| Receita hoje | AdSense + matérias patrocinadas ("Informação publicitária", ex.: Dubena Supermercado) |
| Redes | Facebook, YouTube, Instagram e WhatsApp linkados |
| douglas.com.br | **Não é o portal.** É o site do Grupo Douglas (indústria SP/Manaus), parado desde 2014 e **hackeado com spam** de réplicas. Não usar. |
| portaldouglas.com | Seu, estacionado na Hostinger. Será o portal novo. |

Visual de hoje (prints de 13/12):
- Barra azul com a logo e só 4 itens no menu: Início, Recente, Plantão Policial e Política.
- **Três banners grandes antes da primeira notícia** (Lourival da Saúde, Prefeitura de Laranjal, Prefeitura de Marquinho). No computador, a primeira manchete só aparece depois de uns 750 px.
- Uma lista única de "Últimas notícias", com títulos em CAIXA ALTA e emoji 🚨, e a barra lateral repetindo os mesmos anúncios.
- Quem compra espaço grande: **prefeituras e figuras públicas**. O sistema de anúncios precisa ter a faixa larga, mas depois das notícias. Também precisa bloquear sozinho a publicidade institucional no período eleitoral.

Como o Douglas gerencia hoje: entra no painel do Blogger (blogger.com), escreve o post, põe marcadores e publica. É simples e grátis; o limite é visual, SEO, anúncios e zero interação.

## 2. Como ligar portaldouglas.com.br (Blogger) e portaldouglas.com (novo)

O domínio .com.br fica com terceiro, mas o Douglas publica nele. Usamos isso a nosso favor em 3 etapas:

1. **Espelho (sem mudar a rotina dele).** O Blogger tem feed público com todos os posts. Um worker importa os 19 mil posts e depois verifica o feed a cada 2–5 min. O Douglas continua postando no Blogger; o post aparece no portal novo sozinho. Mesmos caminhos (`/2026/12/titulo.html`), então qualquer link antigo funciona trocando só o domínio.
2. **Ponte.** No modelo (template) do Blogger colocamos uma faixa "Leia no novo Portal Douglas / baixe o app" e, quando estiver maduro, um redirecionamento por script para a mesma matéria no .com. Precisa que o Douglas seja **administrador** do blog (autor só não edita o modelo).
3. **Inversão.** O Douglas passa a publicar no painel novo. O sistema publica automaticamente no Blogger (API oficial do Blogger, com login dele) um resumo + link para o .com. O .com.br vira vitrine que manda tráfego para o novo.

Fotos: as antigas ficam no CDN do Google (blogger.googleusercontent.com). Um job copia todas para a nossa VPS em segundo plano, para não depender do blog de terceiro.

## 3. Stack proposta (seu padrão Fuse)

Base: o que já está em produção no **fuseaprova** e no **fusai** (fuse-engineering-standard).

| Camada | Escolha | Por quê |
|---|---|---|
| Repo | Monorepo pnpm/Turborepo (`apps/*`, `packages/*`) | Seu padrão |
| API | **Fastify + Zod + Drizzle** | Igual ao fuseaprova |
| Banco/fila | **Postgres 16 + Redis 7 + worker (BullMQ)** | Importador do Blogger, push, contagem de anúncios |
| Site público | **Next.js (SSR/ISR)** | Portal de notícia vive de Google, Google Notícias e prévia no WhatsApp/Facebook. SPA em Vite é ruim para isso. Você já usou Next no divulgapalmital e ChronosNews |
| Painel (redação + anunciante) e app | **React + Vite + React Query** | Seu padrão de painel |
| App Android/iOS | **Capacitor** sobre o mesmo React do app (como fuseaprova) | Uma base só; push nativo, câmera, offline |
| Pagamentos | **Pix via Asaas** | Padrão Fuse já escrito (webhook, idempotência) |
| E-mail | Velomail | Seu |
| IA | fusai (gateway) | Resumo, sugestão de título/tags, leitura em áudio |
| Deploy | Docker Compose na VPS, GHCR por digest, nginx do host, backup antes de migrar, rollback por SHA | Mesmo `deploy.sh`/workflow do fuseaprova/fusai |
| Borda | Cloudflare na frente | "Plantão Policial" viraliza; cache segura pico sem derrubar a VPS |

Decisão a confirmar: **Next.js só no site público** é a única peça fora do seu padrão Vite. Alternativa seria tudo em Vite com pré-renderização, mas notícia nova a cada hora pede SSR.

## 4. Produto: além de ler notícia

### 4.1 Site (visual, layout, responsividade)
- Mobile primeiro (a maior parte vem do WhatsApp/Facebook no celular): manchete grande, "Últimas" em lista, carregamento rápido (meta: LCP < 2,5 s no 4G).
- **Filtro por cidade** fixo no topo (Palmital, Laranjal, Pitanga…), lembrado no aparelho.
- **Faixa "Plantão"** com a última ocorrência ao vivo.
- Categorias limpas: os 285 marcadores viram ~12 editorias + cidade + tags (mapeamento automático na importação).
- Página de matéria: leitura limpa, botão grande de compartilhar no WhatsApp, "relacionadas da mesma cidade", autor real.
- SEO: sitemap de notícias, dados estruturados `NewsArticle`, imagem de prévia, AMP não (desnecessário hoje).
- Modo escuro, fonte ajustável, acessibilidade.

### 4.2 Interação (motivo para voltar)
- **Obituário estruturado**: nome, idade, cidade, velório, horário e local do sepultamento, foto, mural de condolências (moderado). É o conteúdo local mais compartilhado; dá para ter alerta "falecimentos em Palmital".
- **Envie sua notícia/denúncia**: foto/vídeo + localização pelo app ou WhatsApp, cai numa fila da redação.
- **Comentários e reações** com login por celular (código SMS/WhatsApp), moderação e filtro automático de ofensa.
- **Enquetes** em matérias e na home.
- **Utilidade local**: tempo, loterias (resultado automático), farmácia de plantão, vagas de emprego, achados e perdidos, telefones úteis.
- **Sorteios** (ele já faz): só para quem tem o app, patrocinados por anunciante.
- **Concursos e vestibular** com ligação para o Fuse Aprova (a sua contrapartida da parceria).

### 4.3 Sistema de publicidade (o diferencial comercial)
Hoje ele vende "Informação publicitária" à mão (15% dos posts). Proposta:
- **Painel do anunciante**: o comerciante escolhe formato, cidades e período, paga por Pix e vê relatório.
- **Formatos**: banner (topo, meio da matéria, rodapé fixo no celular), matéria patrocinada marcada, **patrocínio de editoria** ("Plantão oferecido por…"), patrocínio do clima/loterias/obituário (funerária), **push patrocinado** (limite de 1 por dia), **ofertas/encartes do comércio** (reaproveita fuse-encarte/fuseofertas), **guia comercial** da cidade (reaproveita divulgapalmital/pulsecity).
- **Segmentação** por cidade e editoria; rodízio justo entre anunciantes do mesmo espaço.
- **Prova de veiculação**: impressões e cliques contados no worker, relatório PDF para o anunciante.
- AdSense fica só para preencher espaço não vendido.

### 4.3b Redação com IA, Estúdio e grupos de WhatsApp
Fluxo de uma matéria em 3 passos, numa tela só:
1. **O que aconteceu**: o Douglas solta fotos/vídeo e escreve do jeito dele, cola a mensagem que recebeu ou dita por áudio.
2. **Revise**: a IA (DeepSeek, pelo gateway **fusai**) devolve título, resumo, texto, cidade, editoria e tags. Também tira dados pessoais do texto público (telefone, CPF). Nada sai sem revisão.
3. **Publicar e avisar**, num clique: portal, push no app (quem segue a cidade/editoria), **grupos de WhatsApp** (aos poucos), Facebook/Instagram com a arte do Estúdio e resumo com link no Blogger.

**Estúdio** (vem do ZapFuse, `zapfuselink/src/studio.js`): Claude e Codex geram a arte do feed, o story e um vídeo vertical narrado (Remotion + TTS) a partir da matéria.

**Grupos de WhatsApp** (motor Rust do ZapFuse, `zapfuselink/motor/`): envia para os grupos dele com intervalo, mostra o progresso e a fila. As **campanhas** do ZapFuse viram campanhas do anunciante também por WhatsApp.

Cuidados:
- O motor de WhatsApp não é a API oficial: há risco de bloqueio do número. Usar um número só do portal, com aquecimento e ritmo do `ritmo.js`, e nunca o número pessoal dele.
- O Estúdio roda o Claude CLI e o Codex com permissões liberadas no mesmo container do app. No portal, separar em container próprio, sem acesso ao banco, só à pasta da matéria.
- O Claude por assinatura (`claude auth login --claudeai`) é pensado para uso pessoal. Para o painel de um cliente, usar chave de API ou rever os termos antes.

### 4.3c Portal das assessorias (prefeituras, câmaras, polícia, empresas)
Hoje o marketing da prefeitura manda a matéria para o Douglas pelo WhatsApp e ele copia à mão.
- Cada órgão tem login próprio (vários usuários da equipe). Envia título, texto, fotos, crédito e contato, e marca se é **notícia** (a redação decide) ou **publicidade institucional paga** (sai marcada como publicidade e entra na cobrança).
- O envio cai na fila **"Envios das prefeituras"** da redação, já no passo 2 (Revise). O Douglas ajusta com a IA ou à mão e publica pelo mesmo botão de sempre.
- A assessoria acompanha a situação de cada envio: Em revisão, Precisa de ajuste (com o comentário da redação), Publicada (com link, leituras e **o que a redação mudou**).
- Quem continuar mandando por WhatsApp para o número da redação não precisa mudar nada: o motor do ZapFuse recebe a mensagem e cria o envio sozinho, ligado ao órgão pelo número de quem mandou.
- Regra de período eleitoral: o sistema bloqueia publicidade institucional paga nas datas da lei, configuradas por eleição.

### 4.4 App Android e iPhone
- Push por **cidade e editoria** que o usuário escolhe (urgente, falecimentos, polícia, ofertas). É o principal motor de retorno.
- **Feed vertical "Resumo do dia"** estilo stories (ideia do feed do garfeed).
- Ler offline, salvar para depois, ouvir a notícia (áudio por IA).
- Câmera direto no "Envie sua notícia".
- Sorteios e cupons exclusivos do app.
- Cuidado Apple: app que é só o site embrulhado é rejeitado (regra 4.2). Push, envio de notícia, offline e sorteio justificam o app.

## 5. O que reaproveitar dos seus repositórios

| Repo | Peça |
|---|---|
| fuseaprova | Esqueleto inteiro: Fastify/Drizzle, Capacitor, docker-compose, deploy.sh, nginx do host, Asaas |
| fusai | Workflow de CI/CD com rollback; gateway de IA |
| fuse-engineering-standard | Auth, super admin com TOTP, notificações, relatórios |
| garfeed | Feed vertical, templates nginx de mídia |
| fuse-encarte / fuseofertas | Ofertas do comércio |
| divulgapalmital / pulsecity | Guia comercial, classificados |
| velomail | E-mail |
| zapfuselink (ZapFuse) | Motor WhatsApp em Rust (grupos), ritmo anti-bloqueio, Estúdio (Claude/Codex, artes, vídeo Remotion), posts no Facebook/Instagram pela Graph API. Hoje é SQLite e CommonJS: portar para Drizzle/Postgres como pacote |
| fuse-control | Monitorar o portal junto das outras apps |

## 6. Fases (rascunho)

| Fase | Entrega | Douglas muda algo? |
|---|---|---|
| 0 | Monorepo + importador Blogger (19 mil posts) + deploy em portaldouglas.com | Não |
| 1 | Site novo com visual, SEO, cidades, plantão, web push. Espelho automático do Blogger | Não |
| 2 | Painel da redação, obituário estruturado, comentários, envie sua notícia. Publicação no novo com teaser automático no Blogger | Passa a postar no novo |
| 3 | Publicidade self-service com Pix e relatórios | Vende pelo sistema |
| 4 | App Android + iOS nas lojas | Divulga o app |
| 5 | Sorteios, enquetes, guia comercial, ofertas, utilidades | — |

## 7. Infra
- VPS Hostinger já acessível: **srv953800** (KVM 4, 16 GB, 200 GB) e **srv953808** (KVM 2, 8 GB). Falta decidir em qual entra.
- DNS de portaldouglas.com: apontar para a VPS escolhida (ou Cloudflare).
- Contas de loja: Google Play (US$ 25 uma vez) e Apple Developer (US$ 99/ano). Definir em nome de quem.

## 8. Perguntas em aberto
1. ~~O Douglas é administrador do Blogger?~~ **Sim** (13/12): a ponte e o redirecionamento pelo modelo são possíveis.
2. Apps nas lojas: na sua conta de desenvolvedor ou na dele? Nome do app: "Portal Douglas"?
3. Qual VPS usar?
4. "Opus": qual aplicação é essa? Não achei repositório com esse nome.
5. Modelo do acordo: você fica com % da publicidade vendida pelo sistema? (muda o desenho do painel de anunciante e do repasse)
6. Existem outros redatores além do Douglas?
