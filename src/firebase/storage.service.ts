import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { basename } from 'path';
import { randomUUID } from 'crypto';
import { getDownloadURL } from 'firebase-admin/storage';
import { FirebaseService } from './firebase.service';

export interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

@Injectable()
export class StorageService {
  constructor(private readonly firebase: FirebaseService) {}

  async uploadImage(productId: string, file: UploadedImage) {
    const fileName = basename(file.originalname);
    if (
      !fileName ||
      fileName !== file.originalname ||
      fileName === '.' ||
      fileName === '..'
    ) {
      throw new BadRequestException('Invalid image filename');
    }

    const filePath = `product_images/${productId}/${fileName}`;
    const downloadToken = randomUUID();
    const storedFile = this.firebase.bucket.file(filePath);

    try {
      await storedFile.save(file.buffer, {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: {
          contentType: file.mimetype,
          metadata: { firebaseStorageDownloadTokens: downloadToken },
        },
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error.code === 409 || error.code === 412)
      ) {
        throw new ConflictException(
          `An image named "${fileName}" already exists for this product`,
        );
      }
      throw error;
    }

    return {
      url: await getDownloadURL(storedFile),
      path: filePath,
    };
  }

  async deleteImage(filePath: string) {
    if (
      !/^product_images\/[A-Za-z0-9]{10}\/.+[^/]$/.test(filePath) ||
      filePath.includes('..') ||
      filePath.endsWith('/')
    ) {
      throw new BadRequestException('Invalid product image path');
    }

    try {
      await this.firebase.bucket.file(filePath).delete();
      return { message: 'Image deleted successfully', path: filePath };
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 404
      ) {
        throw new NotFoundException('Image not found');
      }
      throw error;
    }
  }
}
