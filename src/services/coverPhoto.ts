/**
 * Native fallback (the app is web-only now): upload the picked photo as-is.
 * The image picker's allowsEditing/aspect options already crop it square.
 * See coverPhoto.web.ts for the web version, which crops and resizes.
 */
import { readAsBase64 } from './fileSystem';

export async function prepareCoverPhoto(uri: string): Promise<ArrayBuffer> {
  const binary = atob(await readAsBase64(uri));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
