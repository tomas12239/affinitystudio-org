import { createClient } from "@supabase/supabase-js";

export function getSupabaseClient() {
  const supabaseUrl = process.env.SUPABASE_URL || "";

  let supabaseKey = process.env.SUPABASE_ANON_KEY || "";
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  }

  if (!supabaseUrl || !supabaseKey) {
    throw new Error("Supabase URL or key is not set");
  }

  const client = createClient(supabaseUrl, supabaseKey);

  return client;
}

/**
 * 获取带前缀的表名
 * 用于多项目共用数据库时区分表名
 * 通过环境变量 DB_TABLE_PREFIX 设置前缀（格式：项目名_）
 * 通过环境变量 DB_TABLE_SUFFIX 设置后缀（用于测试）
 * 
 * @param table 表名（不带前缀）
 * @returns 带前缀（和后缀）的表名
 */
export function getTableName(table: string): string {
  const prefix = process.env.DB_TABLE_PREFIX || "";
  const suffix = process.env.DB_TABLE_SUFFIX || "";
  // 如果有前缀，使用 前缀+表名+后缀
  // 如果只有后缀，使用 表名+后缀
  // 如果都没有，使用原表名
  if (prefix) {
    return `${prefix}${table}${suffix}`;
  } else if (suffix) {
    return `${table}${suffix}`;
  } else {
    return table;
  }
}
