import { describe, expect, it } from 'vitest';
import { centavosDe, dataBr, situacao, somarDias, tamanhoNoPortal, taxaCliques, urlRelatorio, whatsappParaExibir } from './logica';

describe('lógica da tela de anúncios', () => {
  it('lê valores em reais', () => {
    expect(centavosDe('150')).toBe(15000);
    expect(centavosDe('150,5')).toBe(15050);
    expect(centavosDe('R$ 1.234,56')).toBe(123456);
    expect(centavosDe('1234,56')).toBe(123456);
    expect(centavosDe('12,345')).toBeNull();
    expect(centavosDe('abc')).toBeNull();
    expect(centavosDe('')).toBeNull();
  });

  it('datas e contas', () => {
    expect(dataBr('2026-12-14')).toBe('14/12/2026');
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(taxaCliques(1, 200)).toBe('0,5%');
    expect(taxaCliques(0, 0)).toBe('–');
    expect(urlRelatorio(3, '2026-12-01', '2026-12-14', true)).toBe('/api/anuncios/relatorio.pdf?anuncianteId=3&de=2026-12-01&ate=2026-12-14');
  });

  it('pré-visualiza a arte no tamanho do portal, sem esticar', () => {
    expect(tamanhoNoPortal(800, 100, 1208)).toEqual({ largura: 800, altura: 100, reduzida: false });
    expect(tamanhoNoPortal(640, 640, 296)).toEqual({ largura: 296, altura: 296, reduzida: true });
    expect(tamanhoNoPortal(1170, 140, 288)).toEqual({ largura: 288, altura: 34, reduzida: true });
  });

  it('situação do anúncio hoje', () => {
    const base = { ativo: true, inicio: null, fim: null, tipo: 'comercial' as const };
    const eleicao = { id: 1, nome: 'Eleições', inicio: '2026-08-16', fim: '2026-10-04' };
    expect(situacao(base, null, '2026-12-14').texto).toBe('No ar');
    expect(situacao({ ...base, ativo: false }, null, '2026-12-14').texto).toBe('Desligado');
    expect(situacao({ ...base, fim: '2026-12-01' }, null, '2026-12-14').texto).toBe('Encerrado em 01/12/2026');
    expect(situacao({ ...base, inicio: '2026-12-20' }, null, '2026-12-14').texto).toBe('Começa em 20/12/2026');
    expect(situacao({ ...base, tipo: 'institucional' }, eleicao, '2026-09-01').texto).toBe('Fora do ar: período eleitoral');
    expect(situacao({ ...base, fim: '2026-12-31' }, null, '2026-12-14')).toEqual({ texto: 'No ar até 31/12/2026', tom: 'ok' });
  });

  it('mostra o WhatsApp formatado', () => {
    expect(whatsappParaExibir('5542999991234')).toBe('(42) 99999-1234');
    expect(whatsappParaExibir(null)).toBe('');
  });
});
