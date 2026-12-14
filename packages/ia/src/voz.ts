/**
 * Voz: transcrever áudio (ditado) e ler a matéria em voz alta (TTS).
 * O fusai ainda não tem áudio; usamos qualquer provedor no formato da OpenAI
 * (`/audio/transcriptions` e `/audio/speech`), configurado por variável de ambiente.
 */
import { textoDoHtml } from '@pd/blogger';
import { ErroIa, postar, type ConexaoIa } from './cliente.js';

export interface ConexaoVoz extends ConexaoIa {
  modeloTranscricao: string;
  modeloFala: string;
  voz: string;
}

export async function transcrever(conexao: ConexaoVoz, audio: Blob, nomeArquivo: string): Promise<string> {
  const form = new FormData();
  form.append('file', audio, nomeArquivo);
  form.append('model', conexao.modeloTranscricao);
  form.append('language', 'pt');
  form.append('response_format', 'json');
  const r = await postar({ ...conexao, timeoutMs: conexao.timeoutMs ?? 120_000 }, '/audio/transcriptions', form);
  const dados = (await r.json().catch(() => null)) as { text?: unknown } | null;
  if (typeof dados?.text !== 'string') throw new ErroIa('resposta_invalida', 'O serviço de transcrição devolveu uma resposta inválida. Tente de novo.');
  return dados.text.trim();
}

/** Limite de entrada do /audio/speech da OpenAI (4096); deixamos folga. */
const TAMANHO_TRECHO = 3800;

/** Divide em trechos que cabem num pedido, sem cortar frase quando dá. */
export function dividirParaFala(texto: string, tamanho = TAMANHO_TRECHO): string[] {
  const frases = texto.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]*\s*/gu) ?? [];
  const trechos: string[] = [];
  let atual = '';
  for (const frase of frases) {
    for (let i = 0; i < frase.length; i += tamanho) {
      const pedaco = frase.slice(i, i + tamanho);
      if (atual && atual.length + pedaco.length > tamanho) {
        trechos.push(atual.trim());
        atual = '';
      }
      atual += pedaco;
    }
  }
  if (atual.trim()) trechos.push(atual.trim());
  return trechos;
}

/** O que é lido: título e texto (sem HTML). */
export function textoParaOuvir(m: { titulo: string; corpoHtml: string }): string {
  return [m.titulo.replace(/[.!?]?$/, '.'), ...textoDoHtml(m.corpoHtml)].join('\n');
}

/** MP3 do texto inteiro (trechos gerados em sequência e emendados; MP3 aceita emenda direta). */
export async function falar(conexao: ConexaoVoz, texto: string): Promise<Uint8Array> {
  const partes: Uint8Array[] = [];
  for (const trecho of dividirParaFala(texto)) {
    const corpo = JSON.stringify({ model: conexao.modeloFala, voice: conexao.voz, input: trecho, response_format: 'mp3' });
    const r = await postar({ ...conexao, timeoutMs: conexao.timeoutMs ?? 120_000 }, '/audio/speech', corpo, { 'content-type': 'application/json' });
    partes.push(new Uint8Array(await r.arrayBuffer()));
  }
  if (!partes.length || partes.every((p) => p.length === 0)) throw new ErroIa('resposta_invalida', 'O serviço de voz não devolveu áudio.');
  return Buffer.concat(partes);
}
