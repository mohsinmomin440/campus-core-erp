import { useRef, useState } from 'react';
import { UploadCloud, FileText, X, CheckCircle2 } from 'lucide-react';
import { FILE_LIMITS } from '@/utils/constants';

export function FileUpload({
  label = 'Upload File',
  accept = '.pdf,.jpg,.jpeg,.png',
  allowedMimeTypes = FILE_LIMITS.DOCUMENT_TYPES,
  maxBytes = FILE_LIMITS.DOCUMENT_MAX_BYTES,
  value,
  onChange,
  error,
}) {
  const inputRef = useRef(null);
  const [localError, setLocalError] = useState('');

  const handleFile = (file) => {
    setLocalError('');
    if (!file) return;
    if (allowedMimeTypes?.length && !allowedMimeTypes.includes(file.type)) {
      setLocalError('Unsupported file format. Please choose an allowed file type.');
      return;
    }
    if (file.size > maxBytes) {
      setLocalError(`File exceeds ${(maxBytes / (1024 * 1024)).toFixed(1)} MB limit.`);
      return;
    }
    onChange?.(file);
  };

  return (
    <div className="space-y-1.5">
      {label && (
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </span>
      )}
      <div
        onClick={() => inputRef.current?.click()}
        className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-blue-500"
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        {value ? (
          <div className="flex w-full items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-left shadow-xs dark:bg-slate-900">
            <div className="flex min-w-0 items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                  {typeof value === 'string' ? value.split('/').pop() : value.name}
                </p>
                {typeof value !== 'string' && (
                  <p className="text-[11px] text-slate-500">
                    {(value.size / 1024).toFixed(1)} KB
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange?.(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
              aria-label="Remove file"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            <UploadCloud className="mb-2 h-6 w-6 text-slate-400" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Click to select file
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
              <FileText className="h-3 w-3" /> Max {(maxBytes / (1024 * 1024)).toFixed(0)} MB ({accept})
            </p>
          </>
        )}
      </div>
      {(localError || error) && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {localError || error}
        </p>
      )}
    </div>
  );
}
