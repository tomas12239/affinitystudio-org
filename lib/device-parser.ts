/**
 * 设备信息解析工具
 * 用于从 User-Agent 字符串中解析设备类型、操作系统、浏览器等信息
 * 兼容 Edge Runtime，不依赖外部库
 */

export interface DeviceInfo {
  device_type: string;        // 'mobile', 'tablet', 'desktop'
  device_os: string;          // 'iOS', 'Android', 'Windows', 'macOS', 'Linux'
  device_browser: string;     // 'Chrome', 'Safari', 'Firefox', 'Edge', 'Opera'
  device_model?: string;      // 'iPhone 14 Pro', 'Samsung Galaxy S23', etc.
  screen_resolution?: string;  // '1920x1080', '375x667', etc.
}

/**
 * 从 User-Agent 字符串解析设备信息
 * @param userAgent User-Agent 字符串
 * @param screenWidth 屏幕宽度（可选，客户端提供）
 * @param screenHeight 屏幕高度（可选，客户端提供）
 * @returns 设备信息对象
 */
export function parseDeviceInfo(
  userAgent: string,
  screenWidth?: number,
  screenHeight?: number
): DeviceInfo {
  if (!userAgent) {
    return {
      device_type: 'desktop',
      device_os: 'Unknown',
      device_browser: 'Unknown'
    };
  }

  const ua = userAgent.toLowerCase();

  // 解析设备类型
  const deviceType = detectDeviceType(ua, screenWidth);

  // 解析操作系统
  const deviceOs = detectOS(ua);

  // 解析浏览器
  const deviceBrowser = detectBrowser(ua);

  // 解析设备型号（移动设备）
  const deviceModel = detectDeviceModel(ua, deviceOs);

  // 解析屏幕分辨率
  const screenResolution = screenWidth && screenHeight
    ? `${screenWidth}x${screenHeight}`
    : undefined;

  return {
    device_type: deviceType,
    device_os: deviceOs,
    device_browser: deviceBrowser,
    device_model: deviceModel,
    screen_resolution: screenResolution
  };
}

/**
 * 检测设备类型
 */
function detectDeviceType(ua: string, screenWidth?: number): string {
  // 移动设备检测
  const mobilePattern = /mobile|android|iphone|ipod|blackberry|opera mini|opera mobi|skyfire|maemo|windows phone|palm|iemobile|symbian|symbianos|fennec|meego|bb10|playbook|tablet|ipad/i;
  const isMobile = mobilePattern.test(ua);

  // 平板设备检测
  const tabletPattern = /ipad|android(?!.*mobile)|tablet|playbook|silk|kindle|windows rt/i;
  const isTablet = tabletPattern.test(ua);

  // 如果提供了屏幕宽度，使用屏幕宽度辅助判断
  if (screenWidth !== undefined) {
    if (screenWidth < 768) {
      return 'mobile';
    } else if (screenWidth < 1024) {
      return 'tablet';
    } else {
      return 'desktop';
    }
  }

  // 基于 User-Agent 判断
  if (isTablet) {
    return 'tablet';
  } else if (isMobile) {
    return 'mobile';
  } else {
    return 'desktop';
  }
}

/**
 * 检测操作系统
 */
function detectOS(ua: string): string {
  if (ua.includes('windows phone')) return 'Windows Phone';
  if (ua.includes('windows nt')) return 'Windows';
  if (ua.includes('mac os x') || ua.includes('macintosh')) return 'macOS';
  if (ua.includes('android')) {
    // 提取 Android 版本
    const androidMatch = ua.match(/android\s([0-9\.]*)/);
    return androidMatch ? `Android ${androidMatch[1]}` : 'Android';
  }
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) {
    // 提取 iOS 版本
    const iosMatch = ua.match(/os\s([0-9_]*)/);
    return iosMatch ? `iOS ${iosMatch[1].replace(/_/g, '.')}` : 'iOS';
  }
  if (ua.includes('linux')) return 'Linux';
  if (ua.includes('ubuntu')) return 'Ubuntu';
  if (ua.includes('fedora')) return 'Fedora';
  if (ua.includes('freebsd')) return 'FreeBSD';
  if (ua.includes('openbsd')) return 'OpenBSD';
  if (ua.includes('netbsd')) return 'NetBSD';
  if (ua.includes('sunos')) return 'Solaris';
  if (ua.includes('blackberry')) return 'BlackBerry';
  if (ua.includes('playbook')) return 'BlackBerry';
  if (ua.includes('bb10')) return 'BlackBerry';
  if (ua.includes('rim')) return 'BlackBerry';

  return 'Unknown';
}

/**
 * 检测浏览器
 */
function detectBrowser(ua: string): string {
  // Chrome (包括 Edge Chromium)
  if (ua.includes('edg/') || ua.includes('edga') || ua.includes('edgios')) {
    return 'Edge';
  }
  if (ua.includes('chrome/') && !ua.includes('edg')) {
    return 'Chrome';
  }

  // Safari
  if (ua.includes('safari/') && !ua.includes('chrome') && !ua.includes('android')) {
    return 'Safari';
  }

  // Firefox
  if (ua.includes('firefox/') || ua.includes('fxios')) {
    return 'Firefox';
  }

  // Opera
  if (ua.includes('opr/') || ua.includes('opera/') || ua.includes('opios')) {
    return 'Opera';
  }

  // Internet Explorer
  if (ua.includes('msie') || ua.includes('trident/')) {
    return 'IE';
  }

  // Samsung Internet
  if (ua.includes('samsungbrowser/')) {
    return 'Samsung Internet';
  }

  // UC Browser
  if (ua.includes('ucbrowser/') || ua.includes('ucweb')) {
    return 'UC Browser';
  }

  // WeChat Browser
  if (ua.includes('micromessenger')) {
    return 'WeChat';
  }

  // QQ Browser
  if (ua.includes('mqqbrowser')) {
    return 'QQ Browser';
  }

  return 'Unknown';
}

/**
 * 检测设备型号（主要用于移动设备）
 */
function detectDeviceModel(ua: string, os: string): string | undefined {
  // iPhone 型号检测
  if (ua.includes('iphone')) {
    // iPhone 15 Pro Max
    if (ua.includes('iphone16,2') || ua.includes('iphone15,3')) return 'iPhone 15 Pro Max';
    // iPhone 15 Pro
    if (ua.includes('iphone16,1') || ua.includes('iphone15,2')) return 'iPhone 15 Pro';
    // iPhone 15 Plus
    if (ua.includes('iphone15,4')) return 'iPhone 15 Plus';
    // iPhone 15
    if (ua.includes('iphone15,1')) return 'iPhone 15';
    // iPhone 14 Pro Max
    if (ua.includes('iphone15,3')) return 'iPhone 14 Pro Max';
    // iPhone 14 Pro
    if (ua.includes('iphone15,2')) return 'iPhone 14 Pro';
    // iPhone 14 Plus
    if (ua.includes('iphone14,8')) return 'iPhone 14 Plus';
    // iPhone 14
    if (ua.includes('iphone14,7')) return 'iPhone 14';
    // iPhone 13 Pro Max
    if (ua.includes('iphone14,3')) return 'iPhone 13 Pro Max';
    // iPhone 13 Pro
    if (ua.includes('iphone14,2')) return 'iPhone 13 Pro';
    // iPhone 13
    if (ua.includes('iphone14,1')) return 'iPhone 13';
    // iPhone 12 Pro Max
    if (ua.includes('iphone13,4')) return 'iPhone 12 Pro Max';
    // iPhone 12 Pro
    if (ua.includes('iphone13,3')) return 'iPhone 12 Pro';
    // iPhone 12
    if (ua.includes('iphone13,2')) return 'iPhone 12';
    // iPhone 11 Pro Max
    if (ua.includes('iphone12,5')) return 'iPhone 11 Pro Max';
    // iPhone 11 Pro
    if (ua.includes('iphone12,3')) return 'iPhone 11 Pro';
    // iPhone 11
    if (ua.includes('iphone12,1')) return 'iPhone 11';
    // iPhone XS Max
    if (ua.includes('iphone11,6')) return 'iPhone XS Max';
    // iPhone XS
    if (ua.includes('iphone11,2')) return 'iPhone XS';
    // iPhone XR
    if (ua.includes('iphone11,8')) return 'iPhone XR';
    // iPhone X
    if (ua.includes('iphone10,6')) return 'iPhone X';
    // iPhone 8 Plus
    if (ua.includes('iphone10,5')) return 'iPhone 8 Plus';
    // iPhone 8
    if (ua.includes('iphone10,4')) return 'iPhone 8';
    // iPhone 7 Plus
    if (ua.includes('iphone10,2')) return 'iPhone 7 Plus';
    // iPhone 7
    if (ua.includes('iphone10,1')) return 'iPhone 7';
    // iPhone 6s Plus
    if (ua.includes('iphone9,4')) return 'iPhone 6s Plus';
    // iPhone 6s
    if (ua.includes('iphone9,3')) return 'iPhone 6s';
    // iPhone 6 Plus
    if (ua.includes('iphone9,2')) return 'iPhone 6 Plus';
    // iPhone 6
    if (ua.includes('iphone9,1')) return 'iPhone 6';
    // 其他 iPhone
    return 'iPhone';
  }

  // iPad 型号检测
  if (ua.includes('ipad')) {
    // iPad Pro 12.9"
    if (ua.includes('ipad13,') || ua.includes('ipad14,') || ua.includes('ipad15,')) return 'iPad Pro 12.9"';
    // iPad Pro 11"
    if (ua.includes('ipad8,') || ua.includes('ipad13,')) return 'iPad Pro 11"';
    // iPad Air
    if (ua.includes('ipad13,') || ua.includes('ipad11,')) return 'iPad Air';
    // iPad
    if (ua.includes('ipad11,') || ua.includes('ipad12,')) return 'iPad';
    // iPad mini
    if (ua.includes('ipad14,') || ua.includes('ipad13,')) return 'iPad mini';
    return 'iPad';
  }

  // Android 设备型号检测（部分常见设备）
  if (os.includes('Android')) {
    // Samsung Galaxy
    if (ua.includes('samsung') || ua.includes('sm-')) {
      const modelMatch = ua.match(/sm-[a-z0-9]+/i);
      if (modelMatch) {
        return `Samsung Galaxy ${modelMatch[0].toUpperCase()}`;
      }
      return 'Samsung Galaxy';
    }

    // Google Pixel
    if (ua.includes('pixel')) {
      const pixelMatch = ua.match(/pixel\s*(\d+)/i);
      if (pixelMatch) {
        return `Google Pixel ${pixelMatch[1]}`;
      }
      return 'Google Pixel';
    }

    // Xiaomi
    if (ua.includes('mi ') || ua.includes('redmi')) {
      return 'Xiaomi';
    }

    // Huawei
    if (ua.includes('huawei') || ua.includes('honor')) {
      return 'Huawei';
    }

    // OnePlus
    if (ua.includes('oneplus')) {
      return 'OnePlus';
    }

    // OPPO
    if (ua.includes('oppo')) {
      return 'OPPO';
    }

    // vivo
    if (ua.includes('vivo')) {
      return 'vivo';
    }

    // 其他 Android 设备
    return 'Android Device';
  }

  return undefined;
}
