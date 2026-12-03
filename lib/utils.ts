import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Gmail邮箱规范化函数，用于防止用户通过Gmail别名薅羊毛
 * 仅对Gmail/Googlemail生效，其他邮箱不处理
 * 
 * 规范化步骤：
 * 1. 小写化
 * 2. 去掉本地名中的"+"及其后缀
 * 3. 删除本地名中的所有"."
 * 4. 域名统一为"gmail.com"
 * 
 * @param email 原始邮箱地址
 * @returns 规范化后的邮箱地址
 * 
 * @example
 * canonicalizeEmailForUniqueness("John.Doe+test@gmail.com") // "johndoe@gmail.com"
 * canonicalizeEmailForUniqueness("a.b.c@gmail.com") // "abc@gmail.com"
 * canonicalizeEmailForUniqueness("user@company.com") // "user@company.com" (不变)
 */
export function canonicalizeEmailForUniqueness(email: string): string {
  if (!email || typeof email !== 'string') {
    return email;
  }

  // 小写化
  const lowerEmail = email.toLowerCase();
  
  // 分离本地名和域名
  const atIndex = lowerEmail.indexOf('@');
  if (atIndex === -1) {
    return email; // 无效邮箱格式，直接返回
  }
  
  const localPart = lowerEmail.substring(0, atIndex);
  const domain = lowerEmail.substring(atIndex + 1);
  
  // 仅对Gmail/Googlemail进行规范化
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') {
    return lowerEmail; // 非Gmail，返回小写化的原邮箱
  }
  
  // Gmail规范化处理
  let canonicalLocal = localPart;
  
  // 1. 去掉"+"及其后缀
  const plusIndex = canonicalLocal.indexOf('+');
  if (plusIndex !== -1) {
    canonicalLocal = canonicalLocal.substring(0, plusIndex);
  }
  
  // 2. 删除所有"."
  canonicalLocal = canonicalLocal.replace(/\./g, '');
  
  // 3. 域名统一为gmail.com
  return `${canonicalLocal}@gmail.com`;
}
