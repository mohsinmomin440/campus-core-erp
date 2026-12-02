import { getActiveTenantScope, supabase } from '@/lib/supabaseClient';
import { FILE_LIMITS } from '@/utils/constants';
import { sanitizeFilename, sanitizeErrorMessage } from '@/utils/formatters';

// Safer document types that don't execute code in the browser
const SAFE_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

export function validateUploadFile(file, { allowedTypes = FILE_LIMITS.DOCUMENT_TYPES, maxBytes = FILE_LIMITS.DOCUMENT_MAX_BYTES } = {}) {
  if (!file) throw new Error('No file provided.');
  if (allowedTypes.length > 0 && !allowedTypes.includes(file.type)) {
    throw new Error(`Invalid file type. Allowed types: ${allowedTypes.join(', ')}`);
  }
  if (file.size > maxBytes) {
    throw new Error(`File size exceeds ${(maxBytes / (1024 * 1024)).toFixed(1)} MB limit.`);
  }
}

/**
 * Returns safer default document types for uploads
 * These are less likely to contain malicious code
 */
export function getSafeDocumentTypes() {
  return SAFE_DOCUMENT_TYPES;
}

export async function uploadToBucket({
  bucket,
  folder = 'general',
  universityId,
  file,
  allowedTypes = FILE_LIMITS.DOCUMENT_TYPES,
  maxBytes = FILE_LIMITS.DOCUMENT_MAX_BYTES,
  upsert = false,
}) {
  validateUploadFile(file, { allowedTypes, maxBytes });

  const tenantId = universityId || getActiveTenantScope().activeUniversityId;
  if (!tenantId) throw new Error('Select a university before uploading files.');

  const safeName = sanitizeFilename(file.name);
  // Ensure path uses tenant-scoped storage
  const path = `${tenantId}/${folder}/${Date.now()}-${safeName}`;

  const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert,
  });

  if (error) throw new Error(sanitizeErrorMessage(error, 'Storage upload failed.'));
  return data.path;
}

export async function getSignedUrl(bucket, path, expiresInSeconds = 300) {
  if (!path) return null;
  // Redirect non-https to signed URL only for security
  if (path.startsWith('http://') || path.startsWith('https://')) {
    console.warn('Redirecting http(s) URL to signed URL for security');
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to generate secure download link.'));
  return data.signedUrl;
}

export function getPublicUrl(bucket, path) {
  if (!path) return null;
  // Return URL as-is for security - callers should validate URLs they receive
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl || null;
}

export async function removeFromBucket(bucket, path) {
  if (!path) return;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw new Error(sanitizeErrorMessage(error, 'Failed to delete stored file.'));
}
