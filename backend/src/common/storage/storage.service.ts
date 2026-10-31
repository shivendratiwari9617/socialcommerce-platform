import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import * as sharp from 'sharp';
import * as mime from 'mime-types';

/**
 * StorageService — local disk storage abstraction.
 *
 * All media is stored under MEDIA_STORAGE_PATH (default: /app/media).
 * Folder structure: /media/<entityType>/<entityId>/<filename>
 *
 * This interface is designed so swapping to cloud object storage
 * (S3, GCS) later is purely a config change — replace this service
 * implementation and update MEDIA_BASE_URL.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly basePath: string;
  private readonly baseUrl: string;

  constructor(private readonly config: ConfigService) {
    this.basePath = config.get<string>('MEDIA_STORAGE_PATH', '/app/media');
    this.baseUrl = config.get<string>('MEDIA_BASE_URL', 'http://localhost/media');
  }

  /**
   * Save a file buffer to disk and return the public URL.
   */
  async save(
    entityType: string,
    entityId: string,
    buffer: Buffer,
    originalName: string,
    mimeType: string,
  ): Promise<{ url: string; filePath: string; fileSizeBytes: number; width?: number; height?: number }> {
    const ext = mime.extension(mimeType) || path.extname(originalName).slice(1) || 'bin';
    const hash = crypto.randomBytes(8).toString('hex');
    const filename = `${hash}.${ext}`;
    const dir = path.join(this.basePath, entityType, entityId);
    const fullPath = path.join(dir, filename);

    await fs.mkdir(dir, { recursive: true });

    let finalBuffer = buffer;
    let width: number | undefined;
    let height: number | undefined;

    // Resize/optimise images with sharp
    if (mimeType.startsWith('image/') && mimeType !== 'image/gif') {
      const image = sharp(buffer);
      const metadata = await image.metadata();
      width = metadata.width;
      height = metadata.height;

      // Cap max dimension at 2048px for storage efficiency
      if (width && width > 2048) {
        finalBuffer = await image.resize({ width: 2048, withoutEnlargement: true }).toBuffer();
      } else {
        finalBuffer = buffer;
      }
    }

    await fs.writeFile(fullPath, finalBuffer);

    const relativePath = path.join(entityType, entityId, filename).replace(/\\/g, '/');
    const url = `${this.baseUrl}/${relativePath}`;

    return { url, filePath: fullPath, fileSizeBytes: finalBuffer.length, width, height };
  }

  /**
   * Generate a thumbnail from an image buffer.
   */
  async saveThumbnail(
    entityType: string,
    entityId: string,
    buffer: Buffer,
    mimeType: string,
  ): Promise<string> {
    if (!mimeType.startsWith('image/')) return '';

    const dir = path.join(this.basePath, entityType, entityId);
    await fs.mkdir(dir, { recursive: true });

    const hash = crypto.randomBytes(6).toString('hex');
    const thumbPath = path.join(dir, `thumb_${hash}.webp`);
    await sharp(buffer).resize({ width: 400, height: 400, fit: 'cover' }).webp({ quality: 75 }).toFile(thumbPath);

    const relative = path.join(entityType, entityId, `thumb_${hash}.webp`).replace(/\\/g, '/');
    return `${this.baseUrl}/${relative}`;
  }

  /**
   * Delete a file from disk. Does not throw if file doesn't exist.
   */
  async delete(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath);
    } catch (err: any) {
      if (err.code !== 'ENOENT') {
        this.logger.warn(`Could not delete file: ${filePath}`, err.message);
      }
    }
  }

  /**
   * Check whether a file exists.
   */
  async exists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }
}
