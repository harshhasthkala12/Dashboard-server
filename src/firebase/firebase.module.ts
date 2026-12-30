import { Module } from '@nestjs/common';
import { FirebaseService } from './firebase.service';
import { StorageService } from './storage.service';

@Module({
  providers: [FirebaseService, StorageService],
  exports: [StorageService, FirebaseService],
})
export class FirebaseModule {}
