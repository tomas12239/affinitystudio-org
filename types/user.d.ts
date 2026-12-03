export interface UserAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  first_landing_page?: string;
  first_landing_path?: string;
  first_referrer?: string;
  first_referrer_domain?: string;
  first_seen_at?: string;
}

export interface UserDeviceInfo {
  device_type?: string;
  device_os?: string;
  device_browser?: string;
  device_model?: string;
  screen_resolution?: string;
}

export type UserAttributionUpdate = UserAttribution & UserDeviceInfo;

export interface User extends UserAttribution, UserDeviceInfo {
  id?: number;
  uuid?: string;
  email: string;
  created_at?: string;
  nickname: string;
  avatar_url: string;
  locale?: string;
  signin_type?: string;
  signin_ip?: string;
  signup_device_hash?: string;
  signin_provider?: string;
  signin_openid?: string;
  credits?: UserCredits;
  invite_code?: string;
  invited_by?: string;
  is_affiliate?: boolean;
  country_code?: string;
  generation_country_code?: string | null;
  country_name?: string;
}

export interface UserCredits {
  one_time_credits?: number;
  monthly_credits?: number;
  total_credits?: number;
  used_credits?: number;
  left_credits: number;
  free_credits?: number;
  is_recharged?: boolean;
  is_pro?: boolean;
}
