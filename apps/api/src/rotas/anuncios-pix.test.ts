import { describe, expect, it } from 'vitest';
import { crc16, gerarBrCode, lerBrCode, normalizarChave, novoTxid } from './anuncios-pix.js';

describe('BR Code do Pix', () => {
  it('CRC16-CCITT confere com o valor de referência e com o exemplo do Banco Central', () => {
    expect(crc16('123456789')).toBe('29B1');
    // Exemplo do Manual de Padrões para Iniciação do Pix (BCB).
    const exemplo =
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D';
    expect(gerarBrCode({ chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Fulano de Tal', cidade: 'BRASILIA' })).toBe(exemplo);
  });

  it('monta valor, txid, nome e cidade sem acento e no tamanho máximo', () => {
    const txid = novoTxid();
    expect(txid).toMatch(/^[A-Z0-9]{25}$/);
    const p = gerarBrCode({ chave: '+5542999998888', nome: 'Douglas Souza Comunicação e Publicidade Ltda', cidade: 'São João do Triunfo', valorCentavos: 15050, txid });
    const c = lerBrCode(p);
    expect(c['00']).toBe('01');
    expect(lerBrCode(c['26']!)).toEqual({ '00': 'br.gov.bcb.pix', '01': '+5542999998888' });
    expect(c['52']).toBe('0000');
    expect(c['53']).toBe('986');
    expect(c['54']).toBe('150.50');
    expect(c['58']).toBe('BR');
    expect(c['59']).toBe('Douglas Souza Comunicacao');
    expect(c['60']).toBe('Sao Joao do Tri');
    expect(lerBrCode(c['62']!)).toEqual({ '05': txid });
    expect(p.slice(-8, -4)).toBe('6304');
    expect(crc16(p.slice(0, -4))).toBe(p.slice(-4));
  });

  it('txid inválido vira ***', () => {
    expect(lerBrCode(lerBrCode(gerarBrCode({ chave: 'a@b.com', nome: 'X', cidade: 'Y', txid: 'com espaço' }))['62']!)['05']).toBe('***');
  });

  it('valida e normaliza a chave', () => {
    expect(normalizarChave('529.982.247-25')).toEqual({ chave: '52998224725', tipo: 'cpf' });
    expect(normalizarChave('11.222.333/0001-81')).toEqual({ chave: '11222333000181', tipo: 'cnpj' });
    expect(normalizarChave('Contato@Portal.com')).toEqual({ chave: 'contato@portal.com', tipo: 'email' });
    expect(normalizarChave('(42) 99999-8888')).toEqual({ chave: '+5542999998888', tipo: 'telefone' });
    expect(normalizarChave('+55 42 99999-8888')).toEqual({ chave: '+5542999998888', tipo: 'telefone' });
    expect(normalizarChave('123E4567-E12B-12D1-A456-426655440000')?.tipo).toBe('aleatoria');
    expect(normalizarChave('123.456.789-00')).toBeNull();
    expect(normalizarChave('11.111.111/1111-11')).toBeNull();
    expect(normalizarChave('qualquer coisa')).toBeNull();
  });
});
