import Link from 'next/link';

export function AvisoNaoEncontrado() {
  return (
    <main id="conteudo" className="conteiner principal">
      <section className="cartao caixa">
        <h1 className="hl">Não achamos esta página</h1>
        <p>O endereço pode ter mudado. Veja as últimas notícias na página inicial.</p>
        <Link href="/" className="botao azul">
          Ir para o início
        </Link>
      </section>
    </main>
  );
}

// 404 da raiz: gerada no build, por isso sem dados da API (só a logo no cabeçalho).
export default function NaoEncontrado() {
  return (
    <>
      <header className="cabecalho sobre-azul">
        <div className="conteiner cabecalho-linha" style={{ paddingBottom: 18 }}>
          <Link href="/" className="logo" aria-label="Portal Douglas Souza, início">
            <img src="/logo-portal-douglas.png" alt="Portal Douglas Souza" width={268} height={60} />
          </Link>
        </div>
      </header>
      <AvisoNaoEncontrado />
    </>
  );
}
