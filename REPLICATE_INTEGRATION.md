# Replicate 集成说明

## 概述
本项目已集成 Replicate AI 的图像生成服务，使用官方的 `replicate` npm 包。

## 安装
```bash
pnpm add replicate
```

## 环境变量配置
在 `.env` 文件中添加：
```bash
REPLICATE_API_TOKEN=your_replicate_api_token_here
```

## 使用方法

### API 端点
- **路径**: `/api/demo/gen-image`
- **方法**: POST
- **参数**:
  ```json
  {
    "prompt": "图像描述",
    "provider": "replicate",
    "model": "模型名称"
  }
  ```

### 支持的模型示例
- **Stable Diffusion XL**: `stability-ai/sdxl:39ed52f2a78e934b3ba6e2a89f5b1c712de7dfea535525255b1aa35c5565e08b`
- **其他模型**: 可以在 [Replicate 模型库](https://replicate.com/explore) 中找到

### 代码示例
```typescript
import Replicate from "replicate";

const replicate = new Replicate({
  auth: process.env.REPLICATE_API_TOKEN,
});

const input = {
  prompt: "Make the sheets in the style of the logo. Make the scene natural.",
  output_format: "png"
};

const output = await replicate.run("google/nano-banana", { input });
```

## 测试
使用 `debug/apitest.http` 文件中的测试用例：
```http
POST {{baseUrl}}/api/demo/gen-image
Content-Type: application/json
Authorization: Bearer {{apiKey}}

{
  "prompt": "a beautiful girl running with 2 cats",
  "provider": "replicate",
  "model": "stability-ai/sdxl:39ed52f2a78e934b3ba6e2a89f5b1c712de7dfea535525255b1aa35c5565e08b"
}
```

## 注意事项
1. 确保设置了正确的 `REPLICATE_API_TOKEN`
2. 模型名称需要包含完整的版本哈希
3. 输出格式支持 PNG 和 JPG
4. 生成的图像会自动上传到配置的存储服务
