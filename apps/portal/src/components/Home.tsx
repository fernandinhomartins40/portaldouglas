import Link from 'next/link';
import type { FalecimentoResumo, Home as DadosHome, Materia, MateriaResumo, Ref } from '@/data';
import { horaDe, quando, rotuloHora } from '@/lib/formato';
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
              <Capa src={m.capaUrl} />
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

function PorCidade({ blocos }: { blocos: DadosHome['porCidade'] }) {
  return (
    <section aria-labelledby="porcidade" className="por-cidade">
      <h2 id="porcidade" className="hl">
        Por cidade
      </h2>
      <div className="por-cidade-grade">
        {blocos.map((b) => (
          <div key={b.cidade.slug} className="cartao bloco-cidade">
            <h3>
              <Link href={`/cidade/${b.cidade.slug}`}>{b.cidade.nome}</Link>
            </h3>
            <ul className="lista-links">
              {b.materias.map((m) => (
                <li key={m.id}>
                  <Link href={m.url}>{m.titulo}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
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
  return (
    <>
      {home.plantao && <FaixaPlantao materia={home.plantao} />}
      <main id="conteudo" className="conteiner principal">
        <div className="topo-home">
          <LinhaDoDia itens={home.linhaDoDia} cidade={cidade} />
          <Destaques manchete={home.manchete} destaques={home.destaques} />
          <aside className="area-lateral" aria-label="Falecimentos e publicidade">
            <Falecimentos itens={home.falecimentos} />
            <Publicidade formato="300" />
          </aside>
        </div>
        <Publicidade formato="faixa" />
        {home.porCidade.length > 0 && <PorCidade blocos={home.porCidade} />}
        <Ofertas />
        <ChamadaApp />
        <Concursos />
      </main>
    </>
  );
}
