import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { basename } from 'path';
import { createHash, randomUUID } from 'crypto';
import { getDownloadURL } from 'firebase-admin/storage';
import { FirebaseService } from './firebase.service';

export interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

function getErrorCode(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as { code?: unknown }).code;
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
      const code = getErrorCode(error);
      if (code === 409 || code === 412) {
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

  async uploadCategoryImage(categoryId: string, file: UploadedImage) {
    const fileName = this.validateFileName(file.originalname);
    const filePath = `category_images/${categoryId}/${fileName}`;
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
      const code = getErrorCode(error);
      if (code === 409 || code === 412) {
        throw new ConflictException(
          `An image named "${fileName}" already exists for this category`,
        );
      }
      throw error;
    }

    return {
      url: await getDownloadURL(storedFile),
      path: filePath,
    };
  }

  async uploadReviewImage(uid: string, file: UploadedImage) {
    const fileName = this.validateFileName(file.originalname);
    const owner = createHash('sha256').update(uid).digest('hex');
    const filePath = `review_images/${owner}/${randomUUID()}/${fileName}`;
    const storedFile = this.firebase.bucket.file(filePath);
    await storedFile.save(file.buffer, {
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: {
        contentType: file.mimetype,
        metadata: { firebaseStorageDownloadTokens: randomUUID() },
      },
    });
    return { url: await getDownloadURL(storedFile), path: filePath };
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
      if (getErrorCode(error) === 404) {
        throw new NotFoundException('Image not found');
      }
      throw error;
    }
  }

  private validateFileName(originalName: string) {
    const fileName = basename(originalName);
    if (
      !fileName ||
      fileName !== originalName ||
      fileName === '.' ||
      fileName === '..'
    ) {
      throw new BadRequestException('Invalid image filename');
    }
    return fileName;
  }
}
