export type SharedMediaType = "image" | "video";

export type MediaShare = {
  share_id: string;
  creator_user_uuid?: string | null;
  creator_device_hash?: string | null;
  media_type: SharedMediaType;
  media_url: string;
  preview_url?: string | null;
  model_id?: string | null;
  model_label?: string | null;
  aspect_ratio?: string | null;
  source: string;
  prompt_visible: boolean;
  prompt?: string | null;
  status: "active" | "revoked";
  created_at: string;
  updated_at: string;
};

export type CreateMediaShareInput = {
  mediaType: SharedMediaType;
  mediaUrl: string;
  previewUrl?: string;
  modelId?: string;
  modelLabel?: string;
  aspectRatio?: string;
  source: string;
};
