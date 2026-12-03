import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { Readable } from 'node:stream';
import { fileTypeFromBuffer } from 'file-type';
import {
  CLOUDINARY_CLIENT,
  MAX_IMAGE_SIZE_BYTES,
  PRIVATE_IMAGE_URL_TTL_SECONDS,
} from './storage.constants';

const IMAGE_TYPES = {
  jpg: { mimeType: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
  png: { mimeType: 'image/png', extensions: ['png'] },
  webp: { mimeType: 'image/webp', extensions: ['webp'] },
} as const;

export interface UploadedImage {
  imageUrl: string;
  publicId: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
}

interface CloudinaryUploadResult {
  public_id: string;
  secure_url: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(
    @Inject(CLOUDINARY_CLIENT)
    private readonly cloudinaryClient: typeof cloudinary,
  ) {}

  async uploadImage(
    buffer: Buffer,
    folder: string,
    visibility: 'private' | 'public' = 'private',
  ): Promise<UploadedImage> {
    if (!buffer?.length) {
      throw new BadRequestException('Image content cannot be empty.');
    }
    if (buffer.length > MAX_IMAGE_SIZE_BYTES) {
      throw new BadRequestException('Image must not exceed 5 MB.');
    }

    const detected = await fileTypeFromBuffer(buffer);
    if (!detected || !(detected.ext in IMAGE_TYPES)) {
      throw new BadRequestException(
        'Only JPEG, PNG, and WebP images are supported.',
      );
    }

    try {
      const result = await new Promise<CloudinaryUploadResult>(
        (resolve, reject) => {
          const stream = this.cloudinaryClient.uploader.upload_stream(
            {
              folder,
              resource_type: 'image',
              type: visibility === 'private' ? 'authenticated' : 'upload',
              format: detected.ext,
              allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
            },
            (error, uploaded) => {
              if (error) {
                reject(error);
                return;
              }
              if (!uploaded) {
                reject(new Error('Cloudinary returned no upload result.'));
                return;
              }
              resolve(uploaded);
            },
          );
          stream.once('error', reject);
          Readable.from([buffer]).pipe(stream);
        },
      );

      if (!result.public_id || !result.secure_url) {
        throw new Error('Cloudinary returned an incomplete upload result.');
      }
      return {
        imageUrl: result.secure_url,
        publicId: result.public_id,
        format: result.format,
        bytes: result.bytes,
        width: result.width,
        height: result.height,
      };
    } catch (error) {
      this.logger.error('Cloudinary image upload failed.');
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException('Image storage is unavailable.');
    }
  }

  async deleteImage(publicId: string): Promise<void> {
    try {
      const result = await this.cloudinaryClient.uploader.destroy(publicId, {
        resource_type: 'image',
        type: 'authenticated',
        invalidate: true,
      });

      if (result.result !== 'ok' && result.result !== 'not found') {
        throw new Error('Cloudinary did not confirm asset deletion.');
      }
    } catch {
      this.logger.error('Cloudinary image deletion failed.');
      throw new ServiceUnavailableException('Image storage is unavailable.');
    }
  }

  createPrivateAccessUrl(
    publicId: string,
    format: string,
    expiresInSeconds = PRIVATE_IMAGE_URL_TTL_SECONDS,
  ) {
    if (!publicId || !format) {
      throw new InternalServerErrorException(
        'Private image metadata is unavailable.',
      );
    }

    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    return {
      url: this.cloudinaryClient.utils.private_download_url(publicId, format, {
        resource_type: 'image',
        type: 'authenticated',
        expires_at: expiresAt,
      }),
      expiresAt: new Date(expiresAt * 1000),
    };
  }
}
