import { supabase } from './supabase';

/** Reduz a imagem (máx. 900 px, JPEG) para economizar o armazenamento gratuito. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/svg+xml') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b ?? file), 'image/jpeg', 0.82));
}

export async function uploadImage(file: File, folder: 'produtos' | 'logos' | 'banners' | 'pix'): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error('Use uma imagem PNG, JPG, WEBP ou SVG.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Imagem muito grande (máx. 8 MB antes da compressão).');
  const blob = await shrink(file);
  if (blob.size > 2 * 1024 * 1024) throw new Error('Imagem ainda maior que 2 MB após compressão. Use uma foto menor.');
  const ext = blob.type === 'image/svg+xml' ? 'svg' : blob.type === 'image/png' ? 'png' : 'jpg';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from('product-images').upload(path, blob, { contentType: blob.type || file.type, upsert: false });
  if (error) {
    if (/row-level security|unauthorized|403/i.test(error.message)) throw new Error('Sem permissão para enviar imagens (somente administrador).');
    throw new Error(`Falha no envio da imagem: ${error.message}. Você também pode colar o endereço (URL) de uma imagem.`);
  }
  return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl;
}
