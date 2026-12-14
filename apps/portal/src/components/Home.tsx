import Link from 'next/link';
import type { FalecimentoResumo, Home as DadosHome, Materia, MateriaResumo, Ref } from '@/data';
import { horaDe, quando, rotuloHora } from '@/lib/formato';
import { Fragment } from 'react';
import { Capa, Publicidade, linkAnuncie } from './Moldura';

// shortcut: ofertas fixas do esboço (o contrato ainda não tem ofertas); trocar quando o A8 entregar anúncios.
const OFERTAS = [
  { loja: 'Farma & Farma', oque: 'Ofertas de Natal em Palmital', href: '/2026/12/ofertas-de-natal-na-farma-farma-de.html' },
  { loja: 'Metais Covalchuk', oque: 'Nova tabela de preços de recicláveis', href: '/2026/07/transforme-sucata-em-dinheiro-metais.html' },
  { loja: 'Natal Premiado ACIP', oque: 'Compre no comércio e concorra', href: '/2026/12/natal-premiado-acip-2026-loja-maranata.html' },
];

const chapeu = (m: MateriaResumo) => [m.cidade?.nome, m.editoria.nome].filter(Boolean).join(' · ');
const urgente = (m: MateriaResumo) => m.plantao || m.editoria.slug === 'plantao-policial';

export function FaixaPlantao({ materia }: { materia: Materia }) {
  return (
    <div className="plantao">
      <Link href={materia.url} className="conteiner">
        <span className="plantao-selo">Plantão {horaDe(materia.publicadaEm)}</span>
        <span className="plantao-titulo">{materia.titulo}</span>
      </Link>
    </div>
  );
}

function LinhaDoDia({ itens, cidade }: { itens: MateriaResumo[]; cidade: Ref | null }) {
  return (
    <section aria-labelledby="linha" className="cartao linha-do-dia area-linha">
      <h2 id="linha" className="hl">
        Linha do dia
      </h2>
      <p className="sub">
        {cidade ? `Só o que saiu em ${cidade.nome}, do mais novo ao mais antigo` : 'Tudo o que saiu na região, do mais novo ao mais antigo'}
      </p>
      {itens.length === 0 && <p className="sub">Nada publicado ainda.</p>}
      <ol>
        {itens.map((m) => (
          <li key={m.id}>
            <time className="linha-hora" dateTime={m.publicadaEm}>
              {rotuloHora(m.publicadaEm)}
            </time>
            <span className="linha-trilho" aria-hidden="true">
              <span className={`linha-ponto${urgente(m) ? ' urgente' : ''}`} />
            </span>
            <Link href={m.url}>
              <span className={`linha-tag${urgente(m) ? ' urgente' : ''}`}>{m.cidade?.nome ?? m.editoria.nome}</span>
              {m.titulo}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Destaques({ manchete, destaques }: { manchete: Materia | null; destaques: Materia[] }) {
  return (
    <section aria-label="Destaques" className="area-destaques">
      {manchete ? (
      <article className="cartao manchete">
        <Capa src={manchete.capaUrl} prioridade />
        <div className="manchete-texto">
          <p className={`chapeu${urgente(manchete) ? ' urgente' : ''}`}>{chapeu(manchete)}</p>
          <h1 className="hl">
            <Link href={manchete.url}>{manchete.titulo}</Link>
          </h1>
          <p className="sum">{manchete.resumo}</p>
        </div>
      </article>
      ) : (
        <div className="cartao caixa">
          <h1 className="hl">As notícias chegam em instantes</h1>
          <p>Ainda não há matérias publicadas aqui. Volte daqui a pouco.</p>
        </div>
      )}
      {destaques.length > 0 && (
        <div className="destaques">
          {destaques.map((m) => (
            <article key={m.id} className="cartao destaque">
              <Capa src={m.capaUrl} largura={800} />
              <div className="destaque-texto">
                <p className={`chapeu${urgente(m) ? ' urgente' : ''}`}>{chapeu(m)}</p>
                <h3 className="hl">
                  <Link href={m.url}>{m.titulo}</Link>
                </h3>
              </div>
            </article>
          ))}
        </div>
      )}
      <aside aria-label="Alerta" className="alerta sobre-azul">
        <div>
          <h2 className="hl">Golpes na região: todo dia alguém perde dinheiro</h2>
          <p>Falso advogado, Pix errado, falso parente. Veja os golpes que mais aparecem aqui e como se proteger.</p>
        </div>
        <Link href="/editoria/plantao-policial" className="botao">
          Ver as últimas ocorrências
        </Link>
      </aside>
    </section>
  );
}

function Falecimentos({ itens }: { itens: FalecimentoResumo[] }) {
  return (
    <section aria-labelledby="fal" className="cartao caixa">
      <h2 id="fal" className="hl">
        Falecimentos
      </h2>
      {itens.length ? (
        <ul className="falecimentos-lista">
          {itens.map((f) => (
            <li key={f.id}>
              <Link href={f.url}>{f.titulo}</Link>
              <br />
              <span>{[f.cidade?.nome, `publicada ${quando(f.publicadaEm)}`].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nenhuma nota de falecimento nos últimos dias.</p>
      )}
      <Link href="/falecimentos" className="link-acao">
        Ver todos os falecimentos
      </Link>
      <p className="oferecido">Espaço disponível para patrocínio</p>
    </section>
  );
}

const CIDADES_COM_FOTOS = 6;

/** Cada cidade com uma notícia grande e três menores, todas com foto; as demais cidades viram atalho no fim. */
function PorCidade({ blocos, jaNaPagina }: { blocos: DadosHome['porCidade']; jaNaPagina: Set<string> }) {
  const cheios = blocos
    .map((b) => ({ cidade: b.cidade, materias: b.materias.filter((m) => m.capaUrl && !jaNaPagina.has(m.id)).slice(0, 4) }))
    .filter((b) => b.materias.length === 4)
    .slice(0, CIDADES_COM_FOTOS);
  const outras = blocos.filter((b) => !cheios.some((c) => c.cidade.slug === b.cidade.slug));
  return (
    <div className="por-cidade">
      {cheios.map(({ cidade, materias: [maior, ...menores] }, i) => (
        <Fragment key={cidade.slug}>
        <section aria-labelledby={`cidade-${cidade.slug}`} className="bloco-cidade">
          <div className="bloco-cidade-topo">
            <h2 id={`cidade-${cidade.slug}`} className="hl">
              {cidade.nome}
            </h2>
            <Link href={`/cidade/${cidade.slug}`} className="link-acao">
              Ver tudo de {cidade.nome}
            </Link>
          </div>
          <div className="bloco-cidade-grade">
            <article className="cartao destaque cidade-maior">
              <Link href={maior!.url}>
                <Capa src={maior!.capaUrl} largura={800} />
                <div className="destaque-texto">
                  <p className={`chapeu${urgente(maior!) ? ' urgente' : ''}`}>{maior!.editoria.nome}</p>
                  <h3 className="hl">{maior!.titulo}</h3>
                  <p className="sum">{maior!.resumo}</p>
                </div>
              </Link>
            </article>
            <div className="cidade-menores">
              {menores.map((m) => (
                <article key={m.id} className="cartao cidade-menor">
                  <Link href={m.url}>
                    <Capa src={m.capaUrl} largura={400} />
                    <div>
                      <p className={`chapeu${urgente(m) ? ' urgente' : ''}`}>{m.editoria.nome}</p>
                      <h3 className="hl">{m.titulo}</h3>
                      <time dateTime={m.publicadaEm}>{quando(m.publicadaEm)}</time>
                    </div>
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
        {/* Uma faixa a cada duas cidades: o leitor encontra o anúncio enquanto rola. */}
        {i % 2 === 1 && <Publicidade formato="faixa" espaco={1 + (i - 1) / 2} cidade={cidade.slug} />}
        </Fragment>
      ))}
      {outras.length > 0 && (
        <nav aria-labelledby="outras-cidades" className="cartao outras-cidades">
          <h2 id="outras-cidades">Mais cidades</h2>
          <ul>
            {outras.map(({ cidade }) => (
              <li key={cidade.slug}>
                <Link href={`/cidade/${cidade.slug}`} className="botao contorno">
                  {cidade.nome}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

function Ofertas() {
  return (
    <section aria-labelledby="ofertas" className="ofertas">
      <div className="ofertas-topo">
        <h2 id="ofertas" className="hl">
          Ofertas do comércio local
        </h2>
        <p className="publi-rotulo">Informação publicitária</p>
      </div>
      <div className="ofertas-grade">
        {OFERTAS.map((o) => (
          <Link key={o.loja} href={o.href} className="oferta">
            <strong>{o.loja}</strong>
            <span>{o.oque}</span>
          </Link>
        ))}
        <a href={linkAnuncie()} className="oferta">
          <strong>Seu negócio aqui</strong>
          <span>Fale com a gente e anuncie no portal</span>
        </a>
      </div>
    </section>
  );
}

function ChamadaApp() {
  return (
    <section id="app" aria-labelledby="appcta" className="cartao chamada-app">
      <div>
        <h2 id="appcta" className="hl">
          Saiba primeiro o que acontece na sua cidade
        </h2>
        <p className="sum">
          No app você escolhe as cidades e os assuntos e recebe o aviso na hora. Também participa dos sorteios do comércio e manda foto ou
          vídeo direto para a redação.
        </p>
      </div>
      <div className="botoes">
        {/* shortcut: lojas ainda sem link (app na onda 2); trocar pelas URLs da Play e da App Store. */}
        <span className="botao azul" aria-disabled="true">
          Android: em breve
        </span>
        <span className="botao azul" aria-disabled="true">
          iPhone: em breve
        </span>
      </div>
    </section>
  );
}

function Concursos() {
  return (
    <section id="concursos" aria-labelledby="conc" className="concursos">
      <h2 id="conc" className="hl">
        Concursos abertos no Paraná
      </h2>
      <p>Editais da região com prazos e salários. Estude com simulados gratuitos em parceria com o Fuse Aprova.</p>
      <a href="https://fuseaprova.com.br">Ver concursos no Fuse Aprova</a>
    </section>
  );
}

export function PaginaHome({ home, cidade }: { home: DadosHome; cidade: Ref | null }) {
  const jaNaPagina = new Set([home.plantao, home.manchete, ...home.destaques].flatMap((m) => (m ? [m.id] : [])));
  return (
    <>
      {home.plantao && <FaixaPlantao materia={home.plantao} />}
      <main id="conteudo" className="conteiner principal">
        <div className="topo-home">
          <LinhaDoDia itens={home.linhaDoDia} cidade={cidade} />
          <Destaques manchete={home.manchete} destaques={home.destaques} />
          <aside className="area-lateral" aria-label="Falecimentos e publicidade">
            <Falecimentos itens={home.falecimentos} />
            <Publicidade formato="300" cidade={cidade?.slug} />
          </aside>
        </div>
        <Publicidade formato="faixa" cidade={cidade?.slug} />
        {home.porCidade.length > 0 && <PorCidade blocos={home.porCidade} jaNaPagina={jaNaPagina} />}
        <Ofertas />
        <Publicidade formato="faixa" espaco={5} cidade={cidade?.slug} />
        <ChamadaApp />
        <Concursos />
      </main>
    </>
  );
}
