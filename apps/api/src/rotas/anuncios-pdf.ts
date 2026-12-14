/** Relatório do anunciante em PDF (pdfkit, sem navegador). Fontes padrão do PDF (Helvetica) cobrem os acentos. */
import PDFDocument from 'pdfkit';

export interface Relatorio {
  anunciante: { id: number; nome: string };
  de: string;
  ate: string;
  total: { visualizacoes: number; cliques: number };
  anuncios: { slug: string; texto: string; posicao: string; visualizacoes: number; cliques: number }[];
  dias: { dia: string; visualizacoes: number; cliques: number }[];
  cobrancas: { id: string; anuncio: string; valorCentavos: number; inicio: string; fim: string; status: string; pagaEm: string | null; observacao: string }[];
  totalPagoCentavos: number;
}

const AZUL = '#0D45C9';
const CINZA = '#545B66';
export const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
export const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (n: number) => n.toLocaleString('pt-BR');
const taxa = (cliques: number, vis: number) => (vis ? `${((cliques / vis) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` : '-');

export function gerarPdfRelatorio(r: Relatorio): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Relatório de anúncios: ${r.anunciante.nome}`, Author: 'Portal Douglas' } });
  const partes: Buffer[] = [];
  doc.on('data', (p: Buffer) => partes.push(p));
  const pronto = new Promise<Buffer>((ok, erro) => {
    doc.on('end', () => ok(Buffer.concat(partes)));
    doc.on('error', erro);
  });
  const largura = doc.page.width - 96;

  doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(20).text('Portal Douglas');
  doc.fillColor('#1B1E23').fontSize(14).text(`Relatório de anúncios: ${r.anunciante.nome}`);
  doc.fillColor(CINZA).font('Helvetica').fontSize(10).text(`Período de ${dataBr(r.de)} a ${dataBr(r.ate)}`).moveDown();

  doc.fillColor('#1B1E23').font('Helvetica-Bold').fontSize(12);
  doc.text(`Visualizações: ${num(r.total.visualizacoes)}    Cliques: ${num(r.total.cliques)}    Taxa de cliques: ${taxa(r.total.cliques, r.total.visualizacoes)}`);
  doc.moveDown();

  const tabela = (titulo: string, colunas: [string, number][], linhas: string[][]) => {
    doc.font('Helvetica-Bold').fontSize(12).fillColor(AZUL).text(titulo, 48);
    doc.moveDown(0.3);
    const linha = (celulas: string[], negrito: boolean) => {
      if (doc.y > doc.page.height - 80) doc.addPage();
      const y = doc.y;
      let x = 48;
      doc.font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(negrito ? CINZA : '#1B1E23');
      let altura = 0;
      celulas.forEach((c, i) => {
        const w = colunas[i]![1] * largura;
        doc.text(c, x, y, { width: w - 6 });
        altura = Math.max(altura, doc.y - y);
        x += w;
      });
      doc.y = y + altura + 4;
    };
    linha(colunas.map((c) => c[0]), true);
    if (!linhas.length) linha(['Nada neste período.'], false);
    for (const l of linhas) linha(l, false);
    doc.moveDown();
  };

  tabela(
    'Por anúncio',
    [['Anúncio', 0.46], ['Formato', 0.14], ['Visualizações', 0.14], ['Cliques', 0.12], ['Taxa', 0.14]],
    r.anuncios.map((a) => [a.texto.slice(0, 90), a.posicao, num(a.visualizacoes), num(a.cliques), taxa(a.cliques, a.visualizacoes)]),
  );
  tabela(
    'Por dia',
    [['Dia', 0.3], ['Visualizações', 0.25], ['Cliques', 0.25], ['Taxa', 0.2]],
    r.dias.map((d) => [dataBr(d.dia), num(d.visualizacoes), num(d.cliques), taxa(d.cliques, d.visualizacoes)]),
  );
  tabela(
    'Cobranças',
    [['Anúncio', 0.3], ['Período', 0.26], ['Valor', 0.14], ['Situação', 0.3]],
    r.cobrancas.map((c) => [
      c.anuncio,
      `${dataBr(c.inicio)} a ${dataBr(c.fim)}`,
      reais(c.valorCentavos),
      c.status === 'paga' && c.pagaEm ? `Paga em ${dataBr(c.pagaEm)}` : c.status === 'pendente' ? 'Aguardando pagamento' : 'Cancelada',
    ]),
  );
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#1B1E23').text(`Total pago no período: ${reais(r.totalPagoCentavos)}`, 48);
  doc.end();
  return pronto;
}
