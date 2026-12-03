/**
 * GDPR 适用的欧洲国家列表
 * 包括欧盟成员国（EU）和欧洲经济区（EEA）国家
 */

// 欧盟成员国（EU - 27 国）
const EU_COUNTRIES = [
  'AT', // 奥地利
  'BE', // 比利时
  'BG', // 保加利亚
  'HR', // 克罗地亚
  'CY', // 塞浦路斯
  'CZ', // 捷克
  'DK', // 丹麦
  'EE', // 爱沙尼亚
  'FI', // 芬兰
  'FR', // 法国
  'DE', // 德国
  'GR', // 希腊
  'HU', // 匈牙利
  'IE', // 爱尔兰
  'IT', // 意大利
  'LV', // 拉脱维亚
  'LT', // 立陶宛
  'LU', // 卢森堡
  'MT', // 马耳他
  'NL', // 荷兰
  'PL', // 波兰
  'PT', // 葡萄牙
  'RO', // 罗马尼亚
  'SK', // 斯洛伐克
  'SI', // 斯洛文尼亚
  'ES', // 西班牙
  'SE', // 瑞典
];

// 欧洲经济区（EEA）额外国家（非欧盟但适用 GDPR）
const EEA_ADDITIONAL_COUNTRIES = [
  'IS', // 冰岛
  'LI', // 列支敦士登
  'NO', // 挪威
];

// 其他适用 GDPR 的地区
const OTHER_GDPR_COUNTRIES = [
  'GB', // 英国（脱欧后仍适用 GDPR）
  'CH', // 瑞士
];

// 合并所有适用 GDPR 的国家
export const GDPR_APPLICABLE_COUNTRIES = [
  ...EU_COUNTRIES,
  ...EEA_ADDITIONAL_COUNTRIES,
  ...OTHER_GDPR_COUNTRIES,
];

/**
 * 判断给定国家代码是否为欧洲国家（适用 GDPR）
 * @param countryCode - ISO 3166-1 alpha-2 国家代码（如 'DE', 'FR'）
 * @returns 如果是欧洲国家返回 true，否则返回 false
 */
export function isEuropeanCountry(countryCode: string | null | undefined): boolean {
  if (!countryCode) {
    return false;
  }
  
  return GDPR_APPLICABLE_COUNTRIES.includes(countryCode.toUpperCase());
}

