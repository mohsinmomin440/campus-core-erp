export function formatCurrency(amount, currency = 'INR') {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(value, options = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(timeStr) {
  if (!timeStr) return '—';
  const [hoursStr, minutesStr] = String(timeStr).split(':');
  const h = Number(hoursStr);
  const m = Number(minutesStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatPercentage(value, decimals = 2) {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0.00%';
  return `${num.toFixed(decimals)}%`;
}

export function sanitizeFilename(name) {
  return String(name || 'file')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_');
}

export function getInitials(name) {
  if (!name) return 'CC';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Sanitizes error messages to prevent leaking internal details to users.
 * In production, specific errors are replaced with generic messages.
 */
export function sanitizeErrorMessage(error, defaultMessage = 'An error occurred. Please try again.') {
  if (!error) return defaultMessage;

  // In development, show more details
  if (import.meta.env.DEV) {
    return typeof error === 'string' ? error : error.message || defaultMessage;
  }

  // In production, return generic message
  return defaultMessage;
}
