import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { storage } from './firebase';

export const MENU_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_DIMENSION_PX = 1200;
const COMPRESS_QUALITY_WEBP = 0.84;
const COMPRESS_QUALITY_JPEG = 0.85;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

/**
 * Validates that a user-selected File is a supported image (JPG, JPEG, PNG, WEBP) within 5 MB.
 * Returns a friendly error message if invalid, or null if valid.
 */
export function validateMenuImageFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(file.name);

  const mimeOk = mime ? ALLOWED_MIME_TYPES.has(mime) : false;
  const extOk = ALLOWED_EXTENSIONS.has(ext);

  if (!mimeOk && !(mime === '' && extOk)) {
    return 'Unsupported format. Please select a JPG, JPEG, PNG, or WEBP image.';
  }
  if (!mimeOk && !extOk) {
    return 'Unsupported format. Please select a JPG, JPEG, PNG, or WEBP image.';
  }
  if (file.size <= 0) {
    return 'The selected image file appears to be empty.';
  }
  if (file.size > MENU_IMAGE_MAX_BYTES) {
    return 'Image exceeds the 5 MB maximum size limit. Please choose a smaller photo.';
  }
  return null;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Resizes large images proportionally (max 1200px) and compresses them before upload
 * while preserving visual quality and transparency where applicable.
 */
export async function compressMenuImage(
  file: File
): Promise<{ blob: Blob; contentType: string; extension: string }> {
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(rawUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    if (!srcW || !srcH) {
      throw new Error('Could not read image dimensions.');
    }

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const ext = getFileExtension(file.name) || 'jpg';
      return {
        blob: file,
        contentType: file.type || 'image/jpeg',
        extension: ext === 'jpeg' ? 'jpg' : ext,
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP compression (supports transparency for PNGs and high efficiency for photos)
    const webpBlob = await canvasToBlob(canvas, 'image/webp', COMPRESS_QUALITY_WEBP);
    if (webpBlob && webpBlob.type === 'image/webp') {
      // If no resize was needed and original file is already smaller than compressed WebP, keep original
      if (scale === 1 && file.size <= webpBlob.size && ALLOWED_MIME_TYPES.has(file.type)) {
        const origExt = getFileExtension(file.name) || 'jpg';
        return {
          blob: file,
          contentType: file.type === 'image/jpg' ? 'image/jpeg' : file.type,
          extension: origExt,
        };
      }
      return { blob: webpBlob, contentType: 'image/webp', extension: 'webp' };
    }

    // Fallback to JPEG if WebP encoding is unavailable
    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', COMPRESS_QUALITY_JPEG);
    if (jpegBlob) {
      if (scale === 1 && file.size <= jpegBlob.size && ALLOWED_MIME_TYPES.has(file.type)) {
        const origExt = getFileExtension(file.name) || 'jpg';
        return {
          blob: file,
          contentType: file.type === 'image/jpg' ? 'image/jpeg' : file.type,
          extension: origExt,
        };
      }
      return { blob: jpegBlob, contentType: 'image/jpeg', extension: 'jpg' };
    }

    const fallbackExt = getFileExtension(file.name) || 'jpg';
    return {
      blob: file,
      contentType: file.type || 'image/jpeg',
      extension: fallbackExt,
    };
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

function sanitizePathSegment(raw: string, fallback: string, maxLen: number): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
  return clean || fallback;
}

function buildUniqueFileName(originalName: string, extension: string): string {
  const base = originalName.replace(/\.[^/.]+$/, '');
  const slug = sanitizePathSegment(base.toLowerCase(), 'dish', 24);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${Date.now()}-${rand}-${slug}.${extension}`;
}

/**
 * Checks if a URL points to a menu image inside this app's Firebase Storage bucket.
 */
export function isFirebaseStorageMenuUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const bucket = firebaseConfig.storageBucket;
    if (
      parsed.hostname === 'firebasestorage.googleapis.com' &&
      (!bucket || parsed.pathname.includes(`/b/${bucket}/`)) &&
      parsed.pathname.includes('menu-images')
    ) {
      return true;
    }
    if (
      parsed.hostname === 'storage.googleapis.com' &&
      (!bucket || parsed.pathname.includes(`/${bucket}/`)) &&
      parsed.pathname.includes('menu-images')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function mapStorageErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  if (code === 'storage/unauthorized') {
    return 'Upload denied. Ensure you are signed in as the restaurant owner and Firebase Storage rules are configured.';
  }
  if (code === 'storage/canceled') {
    return 'Image upload was cancelled.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota exceeded. Please check your Firebase project plan.';
  }
  if (code === 'storage/retry-limit-exceeded') {
    return 'Network connection timed out while uploading. Please try again.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Failed to upload image. Please check your connection and try again.';
}

export interface UploadMenuImageOptions {
  itemId: string;
  file: File;
  onProgress?: (percent: number) => void;
  onTaskCreated?: (task: UploadTask) => void;
}

/**
 * Validates, compresses, and uploads a menu item image to Firebase Storage under
 * `menu-images/{itemId}/{uniqueFileName}`, returning its public download URL.
 */
export async function uploadMenuImage({
  itemId,
  file,
  onProgress,
  onTaskCreated,
}: UploadMenuImageOptions): Promise<string> {
  if (!storage) {
    throw new Error('Firebase Storage is not initialized.');
  }

  const validationError = validateMenuImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const { blob, contentType, extension } = await compressMenuImage(file);
  if (blob.size > MENU_IMAGE_MAX_BYTES) {
    throw new Error('Compressed image still exceeds 5 MB. Please select a smaller image.');
  }

  const safeItemId = sanitizePathSegment(itemId, 'item', 64);
  const fileName = buildUniqueFileName(file.name, extension);
  const storagePath = `menu-images/${safeItemId}/${fileName}`;
  const storageRef = ref(storage, storagePath);

  const task = uploadBytesResumable(storageRef, blob, {
    contentType,
    cacheControl: 'public, max-age=31536000',
  });
  onTaskCreated?.(task);

  return new Promise<string>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(
            99,
            Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
          );
          onProgress?.(pct);
        }
      },
      (err) => {
        reject(new Error(mapStorageErrorMessage(err)));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve(downloadUrl);
        } catch (err) {
          reject(new Error(mapStorageErrorMessage(err)));
        }
      }
    );
  });
}

/**
 * Safely deletes a previously uploaded menu image from Firebase Storage.
 * Non-Storage URLs and missing objects are ignored safely.
 */
export async function deleteMenuImageByUrl(url: string): Promise<void> {
  if (!storage || !isFirebaseStorageMenuUrl(url)) return;
  try {
    const targetRef = ref(storage, url);
    await deleteObject(targetRef);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'storage/object-not-found') {
      return;
    }
    console.warn('Could not delete previous menu image from Storage:', err);
  }
}
