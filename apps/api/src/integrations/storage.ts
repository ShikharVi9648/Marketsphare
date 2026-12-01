import fs from 'fs/promises';
import path from 'path';
import { env } from '../config/env';
import { BadRequestError } from '../utils/errors';

export async function storeObject(objectKey: string, buffer: Buffer): Promise<{ key: string; url: string }> {
  const baseDir = path.resolve(env.STORAGE_LOCAL_DIR);
  const resolved = path.resolve(baseDir, objectKey);

  // Prevent path traversal outside storage directory
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new BadRequestError('Invalid object storage key');
  }

  await fs.mkdir(path.dirname(resolved), { recursive: true });
  await fs.writeFile(resolved, buffer);

  return {
    key: objectKey,
    url: `/storage/${objectKey}`,
  };
}
