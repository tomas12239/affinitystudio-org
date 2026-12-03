
import { NextRequest, NextResponse } from "next/server";
import { getCountryFromCloudflare, isCloudflareEnvironment } from "@/lib/cloudflare-country";
import { getClientIp } from "@/lib/ip";

export async function GET(request: NextRequest) {
  try {
    const isCloudflare = await isCloudflareEnvironment();
    const clientIp = await getClientIp();
    const countryInfo = await getCountryFromCloudflare();
    
    // 本地测试：如果没有Cloudflare头，提供手动测试选项
    const testCountries = [
      { code: 'CN', name: '中国' },
      { code: 'US', name: '美国' },
      { code: 'JP', name: '日本' },
      { code: 'RU', name: '俄罗斯' },
      { code: 'GB', name: '英国' }
    ];
    
    return NextResponse.json({
      is_cloudflare: isCloudflare,
      client_ip: clientIp,
      country: countryInfo,
      message: isCloudflare 
        ? "Cloudflare环境检测成功" 
        : "非Cloudflare环境，无法使用CF-IPCountry头",
      local_test: !isCloudflare ? {
        message: "本地测试：您可以手动设置CF-IPCountry头来测试",
        test_countries: testCountries,
        curl_example: "curl -H 'CF-IPCountry: CN' http://localhost:3000/api/test-country"
      } : null
    });
  } catch (error) {
    console.error("国家检测测试失败:", error);
    return NextResponse.json({ 
      error: "检测失败",
      details: error instanceof Error ? error.message : "未知错误"
    }, { status: 500 });
  }
}