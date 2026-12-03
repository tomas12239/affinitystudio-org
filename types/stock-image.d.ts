export type StockImageProvider = "pexels" | "pixabay";

export interface StockImageCandidate {
  provider: StockImageProvider;
  providerAssetId: string;
  providerPageUrl: string;
  providerImageUrl: string;
  authorName?: string;
  authorUrl?: string;
  licenseUrl: string;
  width?: number;
  height?: number;
}

export interface StockImageMatch {
  uuid: string;
  user_uuid: string;
  country_code: string;
  provider: StockImageProvider;
  provider_asset_id: string;
  provider_page_url: string;
  provider_image_url: string;
  stored_image_url: string;
  author_name?: string;
  author_url?: string;
  license_url: string;
  prompt_hash: string;
  search_query: string;
  aspect_ratio?: string;
  source_width?: number;
  source_height?: number;
  rights_status: "provider_api_license";
  authorization_note: string;
  attribution_text: string;
  attribution_url: string;
  attribution_required: boolean;
  standalone_delivery_allowed: boolean;
  request_id: string;
  client_request_id?: string;
  created_at: string;
  updated_at: string;
}

export interface StockImageClientResult {
  match_id: string;
  image_url: string;
  provider: StockImageProvider;
  width?: number;
  height?: number;
}
