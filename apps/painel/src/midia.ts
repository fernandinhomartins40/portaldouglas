import { api } from './api';

const LADO_MAXIMO = 1600;

/**
 * Foto do celular costuma ter 4000 px e 5 MB: reduz para 1600 px (JPEG) antes de enviar, o que também
 * converte formatos que o servidor não aceita (ex.: HEIC, quando o navegador sabe abrir).
 */
async function reduzir(arquivo: File): Promise<Blob> {
  const aceito = /^image\/(jpeg|png|webp)$/.test(arquivo.type);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(arquivo);
  } catch {
    return arquivo; // o servidor confere o formato e responde com a mensagem certa
  }
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  if (aceito && escala === 1) return arquivo;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((ok) => canvas.toBlob((b) => ok(b ?? arquivo), 'image/jpeg', 0.85));
}

/** Envia a foto e devolve o endereço dela (/midia/AAAA/MM/...). */
export async function enviarImagem(arquivo: File): Promise<string> {
  const corpo = await reduzir(arquivo);
  const { url } = await api<{ url: string }>('/api/redacao/midia', {
    method: 'POST',
    body: corpo,
    headers: { 'content-type': corpo.type || 'application/octet-stream' },
  });
  return url;
}
