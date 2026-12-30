import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Bucket } from '@google-cloud/storage';
import { App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';

@Injectable()
export class FirebaseService {
  readonly bucket: Bucket;
  private readonly app: App;

  constructor(configService: ConfigService) {
    const app = this.getOrInitializeApp(configService);
    this.app = app;
    const bucketName = configService.getOrThrow<string>(
      'firebase.storageBucket',
    );
    this.bucket = getStorage(app).bucket(bucketName);
  }

  async verifyCustomerToken(token: string): Promise<string> {
    const { getAuth } = await import('firebase-admin/auth');
    const decoded = await getAuth(this.app).verifyIdToken(token, true);
    return decoded.uid;
  }

  private getOrInitializeApp(configService: ConfigService): App {
    const existingApp = getApps()[0];
    if (existingApp) return existingApp;

    return initializeApp({
      credential: cert({
        projectId: configService.getOrThrow<string>('firebase.projectId'),
        clientEmail: configService.getOrThrow<string>('firebase.clientEmail'),
        privateKey: configService
          .getOrThrow<string>('firebase.privateKey')
          .replace(/\\n/g, '\n'),
      }),
    });
  }
}
