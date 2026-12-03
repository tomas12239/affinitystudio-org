# AI Garden Design - 谷歌登录与Stripe支付集成指南

本文档详细说明了如何在Next.js项目中集成谷歌登录（基于Supabase）和Stripe支付系统。

## 目录
- [谷歌登录集成](#谷歌登录集成)
- [Stripe支付集成](#stripe支付集成)
- [环境变量配置](#环境变量配置)
- [数据库设计](#数据库设计)
- [部署注意事项](#部署注意事项)

---

## 谷歌登录集成

### 1. 依赖包安装

```bash
npm install next-auth@5.0.0-beta.25 google-one-tap@1.0.6
```

### 2. 核心文件结构

#### 2.1 认证配置文件
**文件位置**: `auth/config.ts`

```typescript
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { NextAuthConfig } from "next-auth";

let providers: Provider[] = [];

// Google One Tap Auth
if (
  process.env.NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED === "true" &&
  process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID
) {
  providers.push(
    CredentialsProvider({
      id: "google-one-tap",
      name: "google-one-tap",
      credentials: {
        credential: { type: "text" },
      },
      async authorize(credentials, req) {
        const googleClientId = process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID;
        if (!googleClientId) {
          console.log("invalid google auth config");
          return null;
        }

        const token = credentials!.credential;
        const response = await fetch(
          "https://oauth2.googleapis.com/tokeninfo?id_token=" + token
        );
        
        if (!response.ok) {
          console.log("Failed to verify token");
          return null;
        }

        const payload = await response.json();
        const {
          email,
          sub,
          given_name,
          family_name,
          email_verified,
          picture: image,
        } = payload;

        const user = {
          id: sub,
          name: [given_name, family_name].join(" "),
          email,
          image,
          emailVerified: email_verified ? new Date() : null,
        };

        return user;
      },
    })
  );
}

// Google Auth
if (
  process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true" &&
  process.env.AUTH_GOOGLE_ID &&
  process.env.AUTH_GOOGLE_SECRET
) {
  providers.push(
    GoogleProvider({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    })
  );
}

export const authOptions: NextAuthConfig = {
  providers,
  pages: {
    signIn: "/auth/signin",
  },
  callbacks: {
    async jwt({ token, user, account }) {
      if (user && user.email && account) {
        const dbUser: User = {
          uuid: getUuid(),
          email: user.email,
          nickname: user.name || "",
          avatar_url: user.image || "",
          signin_type: account.type,
          signin_provider: account.provider,
          signin_openid: account.providerAccountId,
          created_at: getIsoTimestr(),
          signin_ip: await getClientIp(),
        };

        try {
          const savedUser = await saveUser(dbUser);
          token.user = {
            uuid: savedUser.uuid,
            email: savedUser.email,
            nickname: savedUser.nickname,
            avatar_url: savedUser.avatar_url,
            created_at: savedUser.created_at,
          };
        } catch (e) {
          console.error("save user failed:", e);
        }
      }
      return token;
    },
  },
};
```

#### 2.2 Google One Tap登录Hook
**文件位置**: `hooks/useOneTapLogin.tsx`

```typescript
"use client";

import googleOneTap from "google-one-tap";
import { signIn } from "next-auth/react";
import { useEffect } from "react";
import { useSession } from "next-auth/react";

export default function () {
  const { data: session, status } = useSession();

  const oneTapLogin = async function () {
    const options = {
      client_id: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID,
      auto_select: false,
      cancel_on_tap_outside: false,
      context: "signin",
    };

    googleOneTap(options, (response: any) => {
      console.log("onetap login ok", response);
      handleLogin(response.credential);
    });
  };

  const handleLogin = async function (credentials: string) {
    const res = await signIn("google-one-tap", {
      credential: credentials,
      redirect: false,
    });
    console.log("signIn ok", res);
  };

  useEffect(() => {
    if (status === "unauthenticated") {
      oneTapLogin();
      const intervalId = setInterval(() => {
        oneTapLogin();
      }, 3000);
      return () => {
        clearInterval(intervalId);
      };
    }
  }, [status]);

  return <></>;
}
```

#### 2.3 登录表单组件
**文件位置**: `components/sign/form.tsx`

```typescript
"use client";

import { SiGoogle } from "react-icons/si";
import { Button } from "@/components/ui/button";
import { signIn } from "next-auth/react";
import { useTranslations } from "next-intl";

export default function SignForm() {
  const t = useTranslations();

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent>
          <div className="grid gap-6">
            <div className="flex flex-col gap-4">
              {process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true" && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => signIn("google")}
                >
                  <SiGoogle className="w-4 h-4" />
                  {t("sign_modal.google_sign_in")}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
```

#### 2.4 NextAuth API路由
**文件位置**: `app/api/auth/[...nextauth]/route.ts`

```typescript
import NextAuth from "next-auth";
import { authOptions } from "@/auth/config";

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
```

### 3. 谷歌登录配置步骤

1. **创建Google Cloud项目**
   - 访问 [Google Cloud Console](https://console.cloud.google.com/)
   - 创建新项目或选择现有项目
   - 启用 Google+ API

2. **配置OAuth 2.0凭据**
   - 在API和服务 > 凭据中创建OAuth 2.0客户端ID
   - 添加授权重定向URI: `http://localhost:3000/api/auth/callback/google`
   - 获取客户端ID和客户端密钥

3. **环境变量配置**
   ```env
   # Google OAuth
   NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true
   NEXT_PUBLIC_AUTH_GOOGLE_ID=your_google_client_id
   AUTH_GOOGLE_ID=your_google_client_id
   AUTH_GOOGLE_SECRET=your_google_client_secret
   
   # Google One Tap
   NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED=true
   ```

---

## Stripe支付集成

### 1. 依赖包安装

```bash
npm install stripe@17.5.0 @stripe/stripe-js@5.4.0
```

### 2. 核心文件结构

#### 2.1 支付API路由
**文件位置**: `app/api/checkout/route.ts`

```typescript
import Stripe from "stripe";
import { insertOrder, updateOrderSession } from "@/models/order";
import { getUserEmail, getUserUuid } from "@/services/user";

export async function POST(req: Request) {
  try {
    let {
      credits,
      currency,
      amount,
      interval,
      product_id,
      product_name,
      valid_months,
      cancel_url,
    } = await req.json();

    const user_uuid = await getUserUuid();
    if (!user_uuid) {
      return respErr("no auth, please sign-in");
    }

    const order_no = getSnowId();
    const order: Order = {
      order_no: order_no,
      created_at: created_at,
      user_uuid: user_uuid,
      user_email: user_email,
      amount: amount,
      interval: interval,
      expired_at: expired_at,
      status: "created",
      credits: credits,
      currency: currency,
      product_id: product_id,
      product_name: product_name,
      valid_months: valid_months,
    };
    
    await insertOrder(order);

    const stripe = new Stripe(process.env.STRIPE_PRIVATE_KEY || "");

    let options: Stripe.Checkout.SessionCreateParams = {
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: currency,
            product_data: {
              name: product_name,
            },
            unit_amount: amount,
            recurring: is_subscription
              ? {
                  interval: interval,
                }
              : undefined,
          },
          quantity: 1,
        },
      ],
      allow_promotion_codes: true,
      metadata: {
        project: process.env.NEXT_PUBLIC_PROJECT_NAME || "",
        product_name: product_name,
        order_no: order_no.toString(),
        user_email: user_email,
        credits: credits,
        user_uuid: user_uuid,
      },
      mode: is_subscription ? "subscription" : "payment",
      success_url: `${process.env.NEXT_PUBLIC_BASE_URL}/pay-success/{CHECKOUT_SESSION_ID}`,
      cancel_url: cancel_url,
    };

    if (currency === "cny") {
      options.payment_method_types = ["wechat_pay", "alipay", "card"];
      options.payment_method_options = {
        wechat_pay: {
          client: "web",
        },
        alipay: {},
      };
    }

    const session = await stripe.checkout.sessions.create(options);
    const stripe_session_id = session.id;
    await updateOrderSession(order_no, stripe_session_id, order_detail);

    return respData({
      public_key: process.env.STRIPE_PUBLIC_KEY,
      order_no: order_no,
      session_id: stripe_session_id,
    });
  } catch (e: any) {
    console.log("checkout failed: ", e);
    return respErr("checkout failed: " + e.message);
  }
}
```

#### 2.2 Stripe Webhook处理
**文件位置**: `app/api/stripe-notify/route.ts`

```typescript
import Stripe from "stripe";
import { handleOrderSession } from "@/services/order";

export async function POST(req: Request) {
  try {
    const stripePrivateKey = process.env.STRIPE_PRIVATE_KEY;
    const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!stripePrivateKey || !stripeWebhookSecret) {
      throw new Error("invalid stripe config");
    }

    const stripe = new Stripe(stripePrivateKey);
    const sign = req.headers.get("stripe-signature") as string;
    const body = await req.text();

    const event = await stripe.webhooks.constructEventAsync(
      body,
      sign,
      stripeWebhookSecret
    );

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        await handleOrderSession(session);
        break;
      }
      default:
        console.log("not handle event: ", event.type);
    }

    return respOk();
  } catch (e: any) {
    console.log("stripe notify failed: ", e);
    return Response.json(
      { error: `handle stripe notify failed: ${e.message}` },
      { status: 500 }
    );
  }
}
```

#### 2.3 订单处理服务
**文件位置**: `services/order.ts`

```typescript
import Stripe from "stripe";
import { findOrderByOrderNo, updateOrderStatus } from "@/models/order";
import { updateCreditForOrder } from "./credit";

export async function handleOrderSession(session: Stripe.Checkout.Session) {
  try {
    if (
      !session ||
      !session.metadata ||
      !session.metadata.order_no ||
      session.payment_status !== "paid"
    ) {
      throw new Error("invalid session");
    }

    const order_no = session.metadata.order_no;
    const paid_email = session.customer_details?.email || session.customer_email || "";
    const paid_detail = JSON.stringify(session);

    const order = await findOrderByOrderNo(order_no);
    if (!order || order.status !== "created") {
      throw new Error("invalid order");
    }

    const paid_at = getIsoTimestr();
    await updateOrderStatus(order_no, "paid", paid_at, paid_email, paid_detail);

    if (order.user_uuid && order.credits > 0) {
      await updateCreditForOrder(order);
    }

    console.log("handle order session successed: ", order_no, paid_at, paid_email);
  } catch (e) {
    console.log("handle order session failed: ", e);
    throw e;
  }
}
```

#### 2.4 前端支付组件
**文件位置**: `components/blocks/pricing/index.tsx`

```typescript
"use client";

import { loadStripe } from "@stripe/stripe-js";
import { toast } from "sonner";

export default function Pricing({ pricing }: { pricing: PricingType }) {
  const handleCheckout = async (item: PricingItem, cn_pay: boolean = false) => {
    try {
      if (!user) {
        setShowSignModal(true);
        return;
      }

      const params = {
        product_id: item.product_id,
        product_name: item.product_name,
        credits: item.credits,
        interval: item.interval,
        amount: cn_pay ? item.cn_amount : item.amount,
        currency: cn_pay ? "cny" : item.currency,
        valid_months: item.valid_months,
      };

      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(params),
      });

      const { code, message, data } = await response.json();
      if (code !== 0) {
        toast.error(message);
        return;
      }

      const { public_key, session_id } = data;
      const stripe = await loadStripe(public_key);
      
      if (!stripe) {
        toast.error("checkout failed");
        return;
      }

      const result = await stripe.redirectToCheckout({
        sessionId: session_id,
      });

      if (result.error) {
        toast.error(result.error.message);
      }
    } catch (e) {
      console.log("checkout failed: ", e);
      toast.error("checkout failed");
    }
  };

  return (
    // 组件JSX
  );
}
```

### 3. Stripe配置步骤

1. **创建Stripe账户**
   - 访问 [Stripe官网](https://stripe.com/) 注册账户
   - 完成账户验证和设置

2. **获取API密钥**
   - 在Stripe Dashboard > 开发者 > API密钥
   - 获取可发布密钥和密钥

3. **配置Webhook**
   - 在Stripe Dashboard > 开发者 > Webhook
   - 添加端点: `https://yourdomain.com/api/stripe-notify`
   - 选择事件: `checkout.session.completed`
   - 获取Webhook签名密钥

4. **环境变量配置**
   ```env
   # Stripe
   STRIPE_PUBLIC_KEY=pk_test_...
   STRIPE_PRIVATE_KEY=sk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   ```

---

## 环境变量配置

### 完整的环境变量列表

```env
# 基础配置
NEXT_PUBLIC_BASE_URL=http://localhost:3000
NEXT_PUBLIC_PROJECT_NAME=AI Garden Design

# 数据库配置 (Supabase)
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Google OAuth
NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true
NEXT_PUBLIC_AUTH_GOOGLE_ID=your_google_client_id
AUTH_GOOGLE_ID=your_google_client_id
AUTH_GOOGLE_SECRET=your_google_client_secret

# Google One Tap
NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED=true

# GitHub OAuth (可选)
NEXT_PUBLIC_AUTH_GITHUB_ENABLED=true
AUTH_GITHUB_ID=your_github_client_id
AUTH_GITHUB_SECRET=your_github_client_secret

# NextAuth
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your_nextauth_secret

# Stripe
STRIPE_PUBLIC_KEY=pk_test_...
STRIPE_PRIVATE_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# 支付配置
NEXT_PUBLIC_PAY_CANCEL_URL=http://localhost:3000/pricing
```

---

## 数据库设计

### 用户表 (users)
```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  uuid VARCHAR(255) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  nickname VARCHAR(255),
  avatar_url TEXT,
  signin_type VARCHAR(50),
  signin_provider VARCHAR(50),
  signin_openid VARCHAR(255),
  signin_ip VARCHAR(45),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 订单表 (orders)
```sql
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  order_no VARCHAR(255) UNIQUE NOT NULL,
  user_uuid VARCHAR(255) NOT NULL,
  user_email VARCHAR(255) NOT NULL,
  amount INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL,
  interval VARCHAR(20) NOT NULL,
  status VARCHAR(20) DEFAULT 'created',
  credits INTEGER DEFAULT 0,
  product_id VARCHAR(255),
  product_name VARCHAR(255),
  valid_months INTEGER DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  expired_at TIMESTAMP,
  paid_at TIMESTAMP,
  paid_email VARCHAR(255),
  paid_detail TEXT,
  stripe_session_id VARCHAR(255),
  order_detail TEXT
);
```

### 积分表 (credits)
```sql
CREATE TABLE credits (
  id SERIAL PRIMARY KEY,
  user_uuid VARCHAR(255) NOT NULL,
  credits INTEGER NOT NULL,
  trans_type VARCHAR(50) NOT NULL,
  order_no VARCHAR(255),
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## 部署注意事项

### 1. 生产环境配置
- 确保所有环境变量在生产环境中正确设置
- 使用HTTPS协议
- 配置正确的域名和重定向URI

### 2. Google OAuth生产配置
- 在Google Cloud Console中添加生产域名
- 更新授权重定向URI为生产域名
- 确保OAuth同意屏幕配置正确

### 3. Stripe生产配置
- 切换到Stripe生产模式
- 更新Webhook端点为生产域名
- 测试支付流程

### 4. 安全注意事项
- 保护所有私钥和密钥
- 使用环境变量存储敏感信息
- 定期轮换密钥
- 监控异常活动

### 5. 性能优化
- 使用CDN加速静态资源
- 优化数据库查询
- 实现适当的缓存策略
- 监控API响应时间

---

## 故障排除

### 常见问题

1. **Google登录失败**
   - 检查客户端ID和密钥是否正确
   - 确认重定向URI配置
   - 检查OAuth同意屏幕设置

2. **Stripe支付失败**
   - 验证API密钥是否正确
   - 检查Webhook配置
   - 确认货币和金额格式

3. **数据库连接问题**
   - 检查Supabase连接配置
   - 确认数据库表结构
   - 验证权限设置

### 调试技巧
- 使用浏览器开发者工具查看网络请求
- 检查服务器日志
- 使用Stripe Dashboard查看支付状态
- 验证环境变量是否正确加载

---

## 总结

本集成指南提供了完整的谷歌登录和Stripe支付系统实现方案。通过遵循这些步骤，您可以在Next.js项目中成功集成这两个重要的功能模块。

关键要点：
1. 正确配置环境变量
2. 实现完整的认证流程
3. 处理支付回调
4. 确保数据一致性
5. 遵循安全最佳实践

如有问题，请参考相关文档或联系技术支持。 