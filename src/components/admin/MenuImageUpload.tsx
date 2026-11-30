import React, { useEffect, useId, useRef, useState } from 'react';
import type { UploadTask } from 'firebase/storage';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  UtensilsCrossed,
} from 'lucide-react';
import {
  MENU_IMAGE_MAX_BYTES,
  uploadMenuImage,
  validateMenuImageFile,
} from '../../lib/menuImageStorage';
import { getSafeImageUrl } from '../../lib/validation';
import { useToast } from '../../context/ToastContext';

interface MenuImageUploadProps {
  itemId: string;
  value: string;
  disabled?: boolean;
  onChange: (nextUrl: string) => void;
  onUploadedNewUrl?: (uploadedUrl: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
}

export function MenuImageUpload({
  itemId,
  value,
  disabled = false,
  onChange,
  onUploadedNewUrl,
  onUploadingChange,
}: MenuImageUploadProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeTaskRef = useRef<UploadTask | null>(null);
  const mountedRef = useRef(true);
  const { showToast } = useToast();

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewBroken, setPreviewBroken] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeTaskRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    setPreviewBroken(false);
  }, [value, localPreviewUrl]);

  const setUploadingState = (next: boolean) => {
    setUploading(next);
    onUploadingChange?.(next);
  };

  const openFilePicker = () => {
    if (disabled || uploading) return;
    fileInputRef.current?.click();
  };

  const processSelectedFile = async (file: File) => {
    if (disabled || uploading) return;

    setErrorMessage(null);
    setStatusMessage(null);

    const validationErr = validateMenuImageFile(file);
    if (validationErr) {
      setErrorMessage(validationErr);
      showToast(validationErr, 'error');
      return;
    }

    // Immediate local preview while compressing and uploading
    const objectUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(objectUrl);
    setProgress(5);
    setUploadingState(true);

    try {
      const downloadUrl = await uploadMenuImage({
        itemId,
        file,
        onTaskCreated: (task) => {
          activeTaskRef.current = task;
        },
        onProgress: (pct) => {
          if (mountedRef.current) {
            setProgress(Math.max(5, pct));
          }
        },
      });

      if (!mountedRef.current) return;

      activeTaskRef.current = null;
      onChange(downloadUrl);
      onUploadedNewUrl?.(downloadUrl);
      setLocalPreviewUrl(null);
      setProgress(100);
      setStatusMessage('Image uploaded and ready to save.');
      showToast('Dish image uploaded!', 'success');
    } catch (err) {
      if (!mountedRef.current) return;
      activeTaskRef.current = null;
      // Preserve any existing item image on failure
      setLocalPreviewUrl(null);
      setProgress(0);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Image upload failed. Existing dish details were preserved.';
      setErrorMessage(msg);
      showToast(msg, 'error');
    } finally {
      if (mountedRef.current) {
        setUploadingState(false);
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so picking the same file again still triggers onChange
    e.target.value = '';
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && !uploading) {
      setDragActive(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled || uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleRemoveImage = () => {
    if (disabled || uploading) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setLocalPreviewUrl(null);
    setProgress(0);
    onChange('');
  };

  const handleCancelUpload = () => {
    if (!uploading) return;
    activeTaskRef.current?.cancel();
  };

  const safeStoredUrl = getSafeImageUrl(value);
  const displayPreviewSrc = localPreviewUrl || safeStoredUrl;
  const maxSizeMb = Math.round(MENU_IMAGE_MAX_BYTES / (1024 * 1024));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
        >
          Dish Photo (optional)
        </label>
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          JPG, PNG, WEBP · Max {maxSizeMb} MB
        </span>
      </div>

      {/* Hidden File Input: supports desktop picker & mobile gallery selection */}
      <input
        id={inputId}
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        disabled={disabled || uploading}
        onChange={handleFileInputChange}
        className="sr-only"
      />

      {!displayPreviewSrc ? (
        /* Empty / Drag-and-drop Upload State */
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
            dragActive
              ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30'
              : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/60 hover:border-zinc-300 dark:hover:border-zinc-600'
          }`}
        >
          <div className="flex flex-col items-center gap-2.5">
            <div className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-xs">
              <ImagePlus className="w-5 h-5" />
            </div>

            <div className="space-y-0.5">
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Drag and drop a dish photo here, or choose from your device
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Automatically optimized for fast customer menu loading
              </p>
            </div>

            <button
              type="button"
              disabled={disabled || uploading}
              onClick={openFilePicker}
              className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Image
            </button>
          </div>
        </div>
      ) : (
        /* Image Preview + Progress / Change / Remove Controls */
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border p-3 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-3 transition-colors ${
            dragActive
              ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-gradient-to-br from-stone-100 to-stone-200 dark:from-zinc-800 dark:to-zinc-900 border border-zinc-200/70 dark:border-zinc-800 flex items-center justify-center">
            {!previewBroken ? (
              <img
                src={displayPreviewSrc}
                alt="Menu item preview"
                referrerPolicy="no-referrer"
                onError={() => setPreviewBroken(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-zinc-400 dark:text-zinc-500 p-4 text-center">
                <UtensilsCrossed className="w-7 h-7 opacity-70" />
                <span className="text-xs">Current image preview unavailable</span>
              </div>
            )}

            {/* Upload Loading & Progress Overlay */}
            {uploading && (
              <div className="absolute inset-0 bg-zinc-950/65 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 text-white">
                <Loader2 className="w-6 h-6 animate-spin text-amber-400 mb-2" />
                <div className="text-xs font-semibold mb-2">
                  Uploading image… <span className="font-mono tabular-nums">{progress}%</span>
                </div>
                <div className="w-full max-w-xs h-2 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelUpload}
                  className="mt-3 px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium transition-colors"
                >
                  Cancel upload
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={openFilePicker}
                className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Change Image
              </button>

              <button
                type="button"
                disabled={disabled || uploading}
                onClick={handleRemoveImage}
                className="min-h-[38px] px-3.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-white dark:bg-zinc-900 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Image
              </button>
            </div>

            {!uploading && (
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Drop new file to replace
              </span>
            )}
          </div>
        </div>
      )}

      {/* Friendly Success Feedback */}
      {statusMessage && !errorMessage && !uploading && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Friendly Error Feedback */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 flex items-center gap-2 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
