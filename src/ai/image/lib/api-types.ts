import type { ImageQuality, ProviderKey } from './provider-config';

export interface GenerateImageRequest {
  prompt: string;
  provider: ProviderKey;
  modelId: string;
  quality?: ImageQuality;
}

export interface GenerateImageResponse {
  image?: string;
  error?: string;
}
