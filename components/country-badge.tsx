"use client";

import { Badge } from "@/components/ui/badge";

interface CountryBadgeProps {
  countryCode?: string;
  countryName?: string;
  showFlag?: boolean;
}

export function CountryBadge({ 
  countryCode, 
  countryName, 
  showFlag = false 
}: CountryBadgeProps) {
  if (!countryCode) {
    return <Badge variant="outline">未知</Badge>;
  }

  // 简单的国旗emoji映射
  const flagEmojis: Record<string, string> = {
    'CN': '🇨🇳',
    'US': '🇺🇸', 
    'JP': '🇯🇵',
    'KR': '🇰🇷',
    'RU': '🇷🇺',
    'GB': '🇬🇧',
    'DE': '🇩🇪',
    'FR': '🇫🇷',
    'CA': '🇨🇦',
    'AU': '🇦🇺',
    'IN': '🇮🇳',
    'BR': '🇧🇷',
    'IT': '🇮🇹',
    'ES': '🇪🇸',
    'NL': '🇳🇱',
    'SE': '🇸🇪',
    'NO': '🇳🇴',
    'DK': '🇩🇰',
    'FI': '🇫🇮',
    'CH': '🇨🇭',
    'AT': '🇦🇹',
    'BE': '🇧🇪',
    'PL': '🇵🇱',
    'CZ': '🇨🇿',
    'HU': '🇭🇺',
    'RO': '🇷🇴',
    'BG': '🇧🇬',
    'HR': '🇭🇷',
    'SI': '🇸🇮',
    'SK': '🇸🇰',
    'LT': '🇱🇹',
    'LV': '🇱🇻',
    'EE': '🇪🇪',
    'IE': '🇮🇪',
    'PT': '🇵🇹',
    'GR': '🇬🇷',
    'CY': '🇨🇾',
    'MT': '🇲🇹',
    'LU': '🇱🇺',
    'SG': '🇸🇬',
    'MY': '🇲🇾',
    'TH': '🇹🇭',
    'VN': '🇻🇳',
    'ID': '🇮🇩',
    'PH': '🇵🇭',
    'TW': '🇹🇼',
    'HK': '🇭🇰',
    'MO': '🇲🇴',
  };

  const flag = showFlag ? (flagEmojis[countryCode] || '🌍') : '';
  const displayName = countryName || countryCode;

  return (
    <Badge variant="outline" className="flex items-center gap-1">
      {flag}
      <span>{displayName}</span>
    </Badge>
  );
}
