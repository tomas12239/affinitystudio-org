export type NormalizedVideoProviderStatus =
  | "waiting"
  | "processing"
  | "succeeded"
  | "failed";

export interface VideoFallbackCreateInput {
  localTaskId: string;
  attemptNo: number;
  prompt: string;
  imageUrl?: string;
  aspectRatio?: string;
  resolution?: string;
  duration: number;
  callbackUrl: string;
}
export interface NormalizedVideoProviderResult {
  externalTaskId: string;
  status: NormalizedVideoProviderStatus;
  progress?: number;
  videoUrls: string[];
  errorCode?: string;
  errorMessage?: string;
  rawState?: string;
  costTime?: number;
  raw: unknown;
}

export interface VideoFallbackProviderAdapter {
  readonly provider: string;
  readonly apiFamily: string;
  readonly model: string;
  createTask(input: VideoFallbackCreateInput): Promise<string>;
  getTaskStatus(externalTaskId: string): Promise<NormalizedVideoProviderResult>;
}
