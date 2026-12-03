# Seed Imagine

Launch production-ready AI photo editing SaaS experiences in hours.

![preview](preview.png)

## Quick Start

1. Clone the repository

```bash
git clone https://github.com/gempix-ai/gempix-ai-template.git
```

2. Install dependencies

```bash
pnpm install
```

3. Run the development server

```bash
pnpm dev
```

## Customize

- Set your environment variables

```bash
cp .env.example .env.local
```

- Set your theme in `app/theme.css`

[shadcn-ui-theme-generator](https://zippystarter.com/tools/shadcn-ui-theme-generator)

- Set your landing page content in `i18n/pages/landing`

- Set your i18n messages in `i18n/messages`

## Deploy

- Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fgempix-ai%2Fgempix-ai-template&project-name=seedimagine&repository-name=seedimagine&redirect-url=https%3A%2F%2Fwww.phototea.art&demo-title=Seed%20Imagine&demo-description=Launch%20AI%20image%20and%20video%20creation%20experiences%20faster.&demo-url=https%3A%2F%2Fwww.phototea.art&demo-image=https%3A%2F%2Fwww.phototea.art%2Fog-home.jpg)

- Deploy to Cloudflare

1. Customize your environment variables

```bash
cp .env.example .env.production
cp wrangler.toml.example wrangler.toml
```

edit your environment variables in `.env.production`

and put all the environment variables under `[vars]` in `wrangler.toml`

2. Deploy

```bash
npm run cf:deploy
```

## Community

- [Seed Imagine](https://www.phototea.art)
- [Documentation](https://docs.phototea.art)
- [Discord](https://discord.gg/HQNnrzjZQS)

## License

- [Seed Imagine SaaS Boilerplate License Agreement](LICENSE)
