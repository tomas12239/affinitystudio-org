"use server";

import { headers } from "next/headers";

/**
 * 基于 Cloudflare CF-IPCountry 头检测用户国家
 * 这是最简单可靠的国家检测方案
 */
export async function getCountryFromCloudflare(): Promise<{
  country_code: string;
  country_name: string;
} | null> {
  try {
    const headersList = await headers();
    const countryCode = headersList.get("cf-ipcountry");
    
    if (!countryCode || countryCode === "XX") {
      return null;
    }

    // 国家代码到中文名称的映射
    const countryNames: Record<string, string> = {
      'CN': '中国',
      'US': '美国', 
      'JP': '日本',
      'KR': '韩国',
      'RU': '俄罗斯',
      'GB': '英国',
      'DE': '德国',
      'FR': '法国',
      'CA': '加拿大',
      'AU': '澳大利亚',
      'IN': '印度',
      'BR': '巴西',
      'IT': '意大利',
      'ES': '西班牙',
      'NL': '荷兰',
      'SE': '瑞典',
      'NO': '挪威',
      'DK': '丹麦',
      'FI': '芬兰',
      'CH': '瑞士',
      'AT': '奥地利',
      'BE': '比利时',
      'PL': '波兰',
      'CZ': '捷克',
      'HU': '匈牙利',
      'RO': '罗马尼亚',
      'BG': '保加利亚',
      'HR': '克罗地亚',
      'SI': '斯洛文尼亚',
      'SK': '斯洛伐克',
      'LT': '立陶宛',
      'LV': '拉脱维亚',
      'EE': '爱沙尼亚',
      'IE': '爱尔兰',
      'PT': '葡萄牙',
      'GR': '希腊',
      'CY': '塞浦路斯',
      'MT': '马耳他',
      'LU': '卢森堡',
      'SG': '新加坡',
      'MY': '马来西亚',
      'TH': '泰国',
      'VN': '越南',
      'ID': '印度尼西亚',
      'PH': '菲律宾',
      'TW': '台湾',
      'HK': '香港',
      'MO': '澳门',
      'XX': '未知'
    };

    return {
      country_code: countryCode,
      country_name: countryNames[countryCode] || countryCode
    };
  } catch (error) {
    console.error('Cloudflare国家检测失败:', error);
    return null;
  }
}

/**
 * 检查是否在Cloudflare环境中
 */
export async function isCloudflareEnvironment(): Promise<boolean> {
  try {
    const headersList = await headers();
    return headersList.get("cf-ipcountry") !== null;
  } catch {
    return false;
  }
}
