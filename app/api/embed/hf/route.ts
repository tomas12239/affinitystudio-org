
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const owner = searchParams.get('owner');
    const space = searchParams.get('space');
    const path = searchParams.get('path') || '+';
    const theme = searchParams.get('__theme') || 'light';

    if (!owner || !space) {
      return NextResponse.json({ error: 'Missing owner or space parameter' }, { status: 400 });
    }

    // 构建目标URL
    const targetUrl = `https://hf.space/embed/${owner}/${space}/${path}?__theme=${theme}`;
    
    // 获取原始HTML
    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; EmbedBot/1.0)',
      },
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to fetch space' }, { status: response.status });
    }

    let html = await response.text();

    // 移除 X-Frame-Options 相关的meta标签
    html = html.replace(/<meta[^>]*http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '');
    html = html.replace(/<meta[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*frame-ancestors[^>]*>/gi, '');

    // 在head中注入base标签
    html = html.replace(
      /<head[^>]*>/i,
      '<head><base href="https://hf.space/">'
    );

    // 返回修改后的HTML
    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Frame-Options': 'ALLOWALL',
        'Cache-Control': 'public, max-age=300', // 5分钟缓存
      },
    });

  } catch (error) {
    console.error('HF Embed proxy error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
