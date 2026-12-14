/** Regras puras da redação: slug e URL no padrão do Blogger, status exibido e o texto da nota de falecimento. */
import type { DadosFalecimento } from '@pd/db';

const FUSO = 'America/Sao_Paulo';
const MAX_SLUG = 80;

/** "Acidente na PR-466 deixa 2 feridos" -> "acidente-na-pr-466-deixa-2-feridos" (corta em palavra inteira). */
export function gerarSlug(titulo: string): string {
  const s = titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length <= MAX_SLUG) return s || 'materia';
  const corte = s.slice(0, MAX_SLUG + 1);
  return corte.slice(0, corte.lastIndexOf('-') > 20 ? corte.lastIndexOf('-') : MAX_SLUG);
}

/** /AAAA/MM/slug.html com ano e mês de Brasília (como o Blogger do portal). */
export function caminhoMateria(data: Date, slug: string): string {
  const [ano, mes] = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit' }).format(data).split('-');
  return `/${ano}/${mes}/${slug}.html`;
}

export type StatusExibido = 'rascunho' | 'revisao' | 'agendada' | 'publicada';
/** Agendar = publicada com data no futuro (a API pública só mostra quando a hora chega). */
export function statusExibido(status: StatusExibido, publicadaEm: Date | null, agora: Date): StatusExibido {
  if (status === 'publicada' && publicadaEm && publicadaEm > agora) return 'agendada';
  return status;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "domingo, 14 de dezembro, às 16h" / "às 8h30" */
export function dataPorExtenso(iso: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  const hora = `${Number(p.hour)}h${p.minute === '00' ? '' : p.minute}`;
  return `${p.weekday}, ${p.day} de ${p.month}, às ${hora}`;
}

function linhaCerimonia(rotulo: string, local: string | null, em: string | null): string {
  const partes = [local?.trim(), em ? dataPorExtenso(em) : null].filter(Boolean) as string[];
  return partes.length ? `<p><strong>${rotulo}:</strong> ${esc(partes.join(', '))}.</p>` : '';
}

export function textoFalecimento(f: DadosFalecimento, cidadeNome: string | null): { titulo: string; resumo: string; corpoHtml: string } {
  const nome = f.nome.trim();
  const idade = f.idade ? `, aos ${f.idade} anos` : '';
  const onde = cidadeNome ? `, em ${cidadeNome}` : '';
  const temHorario = f.velorioEm || f.velorioLocal || f.sepultamentoEm || f.sepultamentoLocal;
  return {
    titulo: `Nota de falecimento: ${nome}${idade}`,
    resumo: `${nome} faleceu${idade}${onde}.${temHorario ? ' Veja onde e quando serão o velório e o sepultamento.' : ''}`,
    corpoHtml: [
      `<p>O Portal Douglas informa, com pesar, o falecimento de <strong>${esc(nome)}</strong>${esc(idade)}${esc(onde)}.</p>`,
      linhaCerimonia('Velório', f.velorioLocal, f.velorioEm),
      linhaCerimonia('Sepultamento', f.sepultamentoLocal, f.sepultamentoEm),
      '<p>Nossos sentimentos à família e aos amigos.</p>',
    ].join(''),
  };
}
