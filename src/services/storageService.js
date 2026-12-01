import { supabase } from '@/lib/supabaseClient';
import { FILE_LIMITS } from '@/utils/constants';
import { sanitizeFilename } from '@/utils/formatters';

export function validateUploadFile(file, { allowedTypes = FILE_LIMITS.DOCUMENT_TYPES, maxBytes = FILE_LIMITS.DOCUMENT_MAX_BYTES } = {}) {
  if (!file) throw new Error('No file provided.');
  if (allowedTypes.length > 0 && !allowedTypes.includes(file.type)) {
    throw new Error(`Invalid file type (${file.type || 'unknown'}). Allowed: ${allowedTypes.join(', ')}`);
  }
  if (file.size > maxBytes) {
    throw new Error(`File size exceeds ${(maxBytes / (1024 * 1024)).toFixed(1)} MB limit.`);
  }
}

export async function uploadToBucket({
  bucket,
  folder = 'general',
  file,
  allowedTypes = FILE_LIMITS.DOCUMENT_TYPES,
  maxBytes = FILE_LIMITS.DOCUMENT_MAX_BYTES,
  upsert = false,
}) {
  validateUploadFile(file, { allowedTypes, maxBytes });

  const safeName = sanitizeFilename(file.name);
  const path = `${folder}/${Date.now()}-${safeName}`;

  const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert,
  });

  if (error) throw new Error(error.message || 'Storage upload failed.');
  return data.path;
}

export async function getSignedUrl(bucket, path, expiresInSeconds = 300) {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);

  if (error) throw new Error(error.message || 'Unable to generate secure download link.');
  return data.signedUrl;
}

export function getPublicUrl(bucket, path) {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl || null;
}

export async function removeFromBucket(bucket, path) {
  if (!path) return;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw new Error(error.message || 'Failed to delete stored file.');
}
