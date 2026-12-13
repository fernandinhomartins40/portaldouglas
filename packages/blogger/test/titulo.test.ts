import { describe, expect, it } from 'vitest';
import { normalizarTitulo } from '../src/index.js';

describe('normalizarTitulo (títulos reais do feed)', () => {
  it.each([
    ['🚨 MORADOR DE PALMITAL ESTÁ DESAPARECIDO; FAMÍLIA PEDE AJUDA PARA ENCONTRÁ-LO', 'Morador de Palmital está desaparecido; família pede ajuda para encontrá-lo'],
    ['🚨 PALMITAL | DELEGADO DR. MÁRCIO FALA SOBRE A BRIGA DE MULHERES; PC INVESTIGA PARTICIPAÇÃO DE MAIS UMA PESSOA', 'Palmital | Delegado Dr. Márcio fala sobre a briga de mulheres; PC investiga participação de mais uma pessoa'],
    ['🚨 ALERTA REGIONAL: ATÉ QUANDO A POPULAÇÃO VAI CONTINUAR SENDO VÍTIMA DE GOLPES? TODOS OS DIAS ALGUÉM TEM PREJUÍZOS!', 'Alerta regional: até quando a população vai continuar sendo vítima de golpes? Todos os dias alguém tem prejuízos!'],
    ['🖤 NOTA DE FALECIMENTO: PALMITAL SE DESPEDE DE MARIA FRYDER, AOS 92 ANOS', 'Nota de falecimento: Palmital se despede de Maria Fryder, aos 92 anos'],
    ['🎄 NATAL PREMIADO ACIP 2026 – Lucas Antunes Odontologia é empresa participante! 🎁🎅', 'Natal premiado ACIP 2026 – Lucas Antunes Odontologia é empresa participante!'],
    ['LARANJAL | PREFEITO MAYCON INAUGURA O SEGUNDO CAMPINHO SINTÉTICO!', 'Laranjal | Prefeito Maycon inaugura o segundo campinho sintético!'],
    ['VEREADORA DANIELA É ELEITA PRESIDENTE DA CÂMARA DE SANTA MARIA DO OESTE APÓS EMPATE NA VOTAÇÃO', 'Vereadora Daniela é eleita presidente da câmara de Santa Maria do Oeste após empate na votação'],
    ['ACIDENTE ENTRE ÔNIBUS DEIXA 3 MORTOS EM SANTA CATARINA', 'Acidente entre ônibus deixa 3 mortos em Santa Catarina'],
    ['🚨 CAMPINA DA LAGOA | Condenado a mais de 23 anos por estupro de vulnerável é preso', 'Campina da Lagoa | Condenado a mais de 23 anos por estupro de vulnerável é preso'],
    ['ATENÇÃO! BR-158, entre Palmital e Marquinho, há várias árvores e galhos sobre a pista', 'Atenção! BR-158, entre Palmital e Marquinho, há várias árvores e galhos sobre a pista'],
    ["É HOJE! TRENTO SUPERMERCADO PROMOVE O 'DIA T', O MAIS BARATO DO MÊS COM OFERTAS IMPERDÍVEIS!", "É hoje! Trento supermercado promove o 'dia T', o mais barato do mês com ofertas imperdíveis!"],
    ['🚨 VICE-PREFEITO REAGE A ATAQUE ARMADO!', 'Vice-prefeito reage a ataque armado!'],
    ['MULHER PERDE R$ 70 MIL EM GOLPE NA BR-277 E PM E SAMU SÃO CHAMADOS EM LARANJEIRAS DO SUL', 'Mulher perde R$ 70 mil em golpe na BR-277 e PM e SAMU são chamados em Laranjeiras do Sul'],
  ])('%s', (bruto, esperado) => {
    expect(normalizarTitulo(bruto)).toBe(esperado);
  });

  it.each([
    'Mulher perde R$ 70 mil em golpe do falso advogado em Laranjal',
    'Ponte do Rio Piquiri, entre Palmital e Marquinho, NÃO está interditada!!!',
    '💥 BB Repasse de Veículos segue com SUPER promoção com condições imperdíveis em Palmital!',
    '8 de Dezembro - Dia da Imaculada Conceição',
  ])('mantém título em caixa normal: %s', (t) => {
    expect(normalizarTitulo(t)).toBe(t.replace(/^💥 /, ''));
  });

  it('converte só o trecho em caixa alta antes do separador', () => {
    expect(normalizarTitulo('🚨 PALMITAL | Briga entre mulheres mobiliza PM e Samu')).toBe('Palmital | Briga entre mulheres mobiliza PM e Samu');
  });
});
