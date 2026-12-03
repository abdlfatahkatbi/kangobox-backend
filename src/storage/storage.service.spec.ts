import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { Writable } from 'node:stream';
import { StorageService } from './storage.service';
import { validateCloudinaryConfiguration } from './storage.module';

const pngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lxcAAAAASUVORK5CYII=',
  'base64',
);

describe('StorageService', () => {
  const uploaded = {
    public_id: 'kangobox/test/image',
    secure_url: 'https://res.cloudinary.com/test/image/authenticated/image.png',
    format: 'png',
    bytes: pngBuffer.length,
    width: 1,
    height: 1,
  };
  let service: StorageService;
  let uploadStream: jest.Mock;
  let destroy: jest.Mock;
  let privateDownloadUrl: jest.Mock;

  beforeEach(() => {
    uploadStream = jest.fn(
      (
        _options: unknown,
        callback: (error?: unknown, result?: typeof uploaded) => void,
      ) => {
        const stream = new Writable({
          write(_chunk, _encoding, done) {
            done();
          },
        });
        stream.once('finish', () => callback(undefined, uploaded));
        return stream;
      },
    );
    destroy = jest.fn().mockResolvedValue({ result: 'ok' });
    privateDownloadUrl = jest
      .fn()
      .mockReturnValue('https://signed.example/image');

    const client = {
      uploader: { upload_stream: uploadStream, destroy },
      utils: { private_download_url: privateDownloadUrl },
    } as unknown as typeof cloudinary;
    service = new StorageService(client);
  });

  it('uploads supported image buffers as private Cloudinary assets', async () => {
    const result = await service.uploadImage(pngBuffer, 'kangobox/test');

    expect(uploadStream).toHaveBeenCalledWith(
      expect.objectContaining({
        folder: 'kangobox/test',
        resource_type: 'image',
        type: 'authenticated',
        format: 'png',
      }),
      expect.any(Function),
    );
    expect(result).toEqual({
      imageUrl: uploaded.secure_url,
      publicId: uploaded.public_id,
      format: 'png',
      bytes: pngBuffer.length,
      width: 1,
      height: 1,
    });
  });

  it('deletes Cloudinary assets by public ID', async () => {
    await service.deleteImage(uploaded.public_id);

    expect(destroy).toHaveBeenCalledWith(uploaded.public_id, {
      resource_type: 'image',
      type: 'authenticated',
      invalidate: true,
    });
  });

  it('sanitizes Cloudinary upload failures', async () => {
    uploadStream.mockImplementationOnce(
      (
        _options: unknown,
        callback: (error?: unknown, result?: typeof uploaded) => void,
      ) => {
        const stream = new Writable({
          write(_chunk, _encoding, done) {
            done();
          },
        });
        stream.once('finish', () =>
          callback(new Error('provider secret detail')),
        );
        return stream;
      },
    );

    await expect(
      service.uploadImage(pngBuffer, 'kangobox/test'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Image storage is unavailable.',
    });
  });

  it('rejects empty and unsupported image buffers', async () => {
    await expect(
      service.uploadImage(Buffer.alloc(0), 'test'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.uploadImage(Buffer.from('not an image'), 'test'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it('returns only short-lived signed URLs for private assets', () => {
    const access = service.createPrivateAccessUrl(uploaded.public_id, 'png');

    expect(privateDownloadUrl).toHaveBeenCalledWith(
      uploaded.public_id,
      'png',
      expect.objectContaining({
        resource_type: 'image',
        type: 'authenticated',
        expires_at: expect.any(Number),
      }),
    );
    expect(access.url).toBe('https://signed.example/image');
    expect(access.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects incomplete Cloudinary configuration without revealing credentials', () => {
    expect(() => validateCloudinaryConfiguration('cloud', 'key', '')).toThrow(
      'Cloudinary configuration is incomplete.',
    );
  });

  it('sanitizes Cloudinary deletion failures', async () => {
    destroy.mockRejectedValueOnce(new Error('provider secret detail'));

    await expect(
      service.deleteImage(uploaded.public_id),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
