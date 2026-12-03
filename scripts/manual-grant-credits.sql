-- 补发积分 SQL
-- 用户 UUID: 7ec216a8-0692-4199-81be-d6680d7e6416
-- 邮箱: pmaccafraidh@gmail.com
-- 积分: 12000
-- 到期时间: 2027-02-26 17:39:49.06
-- 订单状态已改为 paid，此脚本向 dreaminai_credits 插入一条 order_pay 记录

-- 方案一：关联该用户最近一条已支付订单的 order_no（推荐）
INSERT INTO public.dreaminai_credits (
  trans_no,
  user_uuid,
  trans_type,
  credits,
  order_no,
  expired_at
)
SELECT
  gen_random_uuid()::text,
  '7ec216a8-0692-4199-81be-d6680d7e6416',
  'order_pay',
  12000,
  o.order_no,
  '2027-02-26 17:39:49.06'::timestamp with time zone
FROM (
  SELECT order_no
  FROM public.dreaminai_orders
  WHERE user_uuid = '7ec216a8-0692-4199-81be-d6680d7e6416'
    AND status = 'paid'
  ORDER BY COALESCE(paid_at, created_at) DESC
  LIMIT 1
) o;

-- 若上面因“该用户没有 paid 订单”导致 0 行插入，用方案二（不关联 order_no）：
-- INSERT INTO public.dreaminai_credits (
--   trans_no,
--   user_uuid,
--   trans_type,
--   credits,
--   order_no,
--   expired_at
-- )
-- VALUES (
--   gen_random_uuid()::text,
--   '7ec216a8-0692-4199-81be-d6680d7e6416',
--   'order_pay',
--   12000,
--   '',
--   '2027-02-26 17:39:49.06'::timestamp with time zone
-- );
