# Verified revenue SEO monitor

Daily monitor for publicly verified web-product revenue from TrustMRR and ShowMRR. It stores daily snapshots in KV, ranks new/growing products, and sends concise Chinese opportunity cards to Feishu.

Metric boundary: Stripe/Creem checkout referrals in Similarweb or Semrush prove that a site uses a payment flow; they do not prove revenue. Local monthly exports cannot be read by a Cloudflare Worker. They should be imported separately when a new export is available.

Schedule: `07:05 Asia/Shanghai` (`23:05 UTC`). A heartbeat is sent even when no opportunity crosses the threshold.
