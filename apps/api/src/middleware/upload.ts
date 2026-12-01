import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { BadRequestError } from '../utils/errors';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'text/csv']);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

export const safeUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new BadRequestError(`Unsupported file type: ${file.mimetype}`));
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp', '.csv'].includes(ext)) {
      return cb(new BadRequestError(`Unsupported file extension: ${ext}`));
    }
    cb(null, true);
  },
});

export function buildSafeObjectKey(originalName: string, prefix = 'uploads'): string {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return `${prefix}/${uuidv4()}${ext}`;
}
