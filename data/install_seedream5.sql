-- Seedream5 数据库表（前缀: seedream5_）
-- 在 Supabase SQL Editor 中执行此脚本
-- 用于多项目共用数据库时区分表名

-- 创建序列
CREATE SEQUENCE IF NOT EXISTS seedream5_affiliates_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_apikeys_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_credits_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_feedbacks_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_image_generations_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_orders_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_posts_id_seq;
CREATE SEQUENCE IF NOT EXISTS seedream5_users_id_seq;

-- 创建表 affiliates
CREATE TABLE IF NOT EXISTS public.seedream5_affiliates (
  id integer NOT NULL DEFAULT nextval('seedream5_affiliates_id_seq'::regclass),
  user_uuid character varying NOT NULL,
  created_at timestamp with time zone,
  status character varying NOT NULL DEFAULT ''::character varying,
  invited_by character varying NOT NULL,
  paid_order_no character varying NOT NULL DEFAULT ''::character varying,
  paid_amount integer NOT NULL DEFAULT 0,
  reward_percent integer NOT NULL DEFAULT 0,
  reward_amount integer NOT NULL DEFAULT 0,
  CONSTRAINT seedream5_affiliates_pkey PRIMARY KEY (id)
);

-- 创建表 apikeys
CREATE TABLE IF NOT EXISTS public.seedream5_apikeys (
  id integer NOT NULL DEFAULT nextval('seedream5_apikeys_id_seq'::regclass),
  api_key character varying NOT NULL UNIQUE,
  title character varying,
  user_uuid character varying NOT NULL,
  created_at timestamp with time zone,
  status character varying,
  CONSTRAINT seedream5_apikeys_pkey PRIMARY KEY (id)
);

-- 创建表 credits
CREATE TABLE IF NOT EXISTS public.seedream5_credits (
  id integer NOT NULL DEFAULT nextval('seedream5_credits_id_seq'::regclass),
  trans_no character varying NOT NULL UNIQUE,
  created_at timestamp with time zone,
  user_uuid character varying NOT NULL,
  trans_type character varying NOT NULL,
  credits integer NOT NULL,
  order_no character varying,
  expired_at timestamp with time zone,
  CONSTRAINT seedream5_credits_pkey PRIMARY KEY (id)
);

-- 创建表 feedbacks
CREATE TABLE IF NOT EXISTS public.seedream5_feedbacks (
  id integer NOT NULL DEFAULT nextval('seedream5_feedbacks_id_seq'::regclass),
  created_at timestamp with time zone,
  status character varying,
  user_uuid character varying,
  content text,
  rating integer,
  CONSTRAINT seedream5_feedbacks_pkey PRIMARY KEY (id)
);

-- 创建表 image_generations
CREATE TABLE IF NOT EXISTS public.seedream5_image_generations (
  id integer NOT NULL DEFAULT nextval('seedream5_image_generations_id_seq'::regclass),
  uuid character varying NOT NULL UNIQUE,
  user_uuid character varying NOT NULL,
  original_image_url character varying,
  generated_image_url character varying,
  theme character varying NOT NULL,
  elements text,
  status character varying NOT NULL,
  credits_used integer NOT NULL,
  replicate_prediction_id character varying,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  kie_task_id character varying,
  kie_original_url text,
  r2_url text,
  provider character varying,
  model character varying,
  error_message text,
  cost_time integer,
  evolink_task_id character varying,
  evolink_original_url text,
  CONSTRAINT seedream5_image_generations_pkey PRIMARY KEY (id)
);

-- 创建表 orders
CREATE TABLE IF NOT EXISTS public.seedream5_orders (
  id integer NOT NULL DEFAULT nextval('seedream5_orders_id_seq'::regclass),
  order_no character varying NOT NULL UNIQUE,
  created_at timestamp with time zone,
  user_uuid character varying NOT NULL DEFAULT ''::character varying,
  user_email character varying NOT NULL DEFAULT ''::character varying,
  amount integer NOT NULL,
  interval character varying,
  expired_at timestamp with time zone,
  status character varying NOT NULL,
  stripe_session_id character varying,
  credits integer NOT NULL,
  currency character varying,
  sub_id character varying,
  sub_interval_count integer,
  sub_cycle_anchor integer,
  sub_period_end integer,
  sub_period_start integer,
  sub_times integer,
  product_id character varying,
  product_name character varying,
  valid_months integer,
  order_detail text,
  paid_at timestamp with time zone,
  paid_email character varying,
  paid_detail text,
  CONSTRAINT seedream5_orders_pkey PRIMARY KEY (id)
);

-- 创建表 posts
CREATE TABLE IF NOT EXISTS public.seedream5_posts (
  id integer NOT NULL DEFAULT nextval('seedream5_posts_id_seq'::regclass),
  uuid character varying NOT NULL UNIQUE,
  slug character varying,
  title character varying,
  description text,
  content text,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  status character varying,
  cover_url character varying,
  author_name character varying,
  author_avatar_url character varying,
  locale character varying,
  CONSTRAINT seedream5_posts_pkey PRIMARY KEY (id)
);

-- 创建表 users
CREATE TABLE IF NOT EXISTS public.seedream5_users (
  id integer NOT NULL DEFAULT nextval('seedream5_users_id_seq'::regclass),
  uuid character varying NOT NULL UNIQUE,
  email character varying NOT NULL,
  created_at timestamp with time zone,
  nickname character varying,
  avatar_url character varying,
  locale character varying,
  signin_type character varying,
  signin_ip character varying,
  signin_provider character varying,
  signin_openid character varying,
  invite_code character varying NOT NULL DEFAULT ''::character varying,
  updated_at timestamp with time zone,
  invited_by character varying NOT NULL DEFAULT ''::character varying,
  is_affiliate boolean NOT NULL DEFAULT false,
  utm_source character varying,
  country_code character varying,
  country_name character varying,
  CONSTRAINT seedream5_users_pkey PRIMARY KEY (id)
);

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_seedream5_affiliates_user_uuid ON public.seedream5_affiliates(user_uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_affiliates_invited_by ON public.seedream5_affiliates(invited_by);
CREATE INDEX IF NOT EXISTS idx_seedream5_affiliates_paid_order_no ON public.seedream5_affiliates(paid_order_no);

CREATE INDEX IF NOT EXISTS idx_seedream5_apikeys_user_uuid ON public.seedream5_apikeys(user_uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_apikeys_api_key ON public.seedream5_apikeys(api_key);
CREATE INDEX IF NOT EXISTS idx_seedream5_apikeys_status ON public.seedream5_apikeys(status);

CREATE INDEX IF NOT EXISTS idx_seedream5_credits_user_uuid ON public.seedream5_credits(user_uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_credits_trans_no ON public.seedream5_credits(trans_no);
CREATE INDEX IF NOT EXISTS idx_seedream5_credits_order_no ON public.seedream5_credits(order_no);
CREATE INDEX IF NOT EXISTS idx_seedream5_credits_expired_at ON public.seedream5_credits(expired_at);

CREATE INDEX IF NOT EXISTS idx_seedream5_feedbacks_user_uuid ON public.seedream5_feedbacks(user_uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_feedbacks_status ON public.seedream5_feedbacks(status);

CREATE INDEX IF NOT EXISTS idx_seedream5_image_generations_user_uuid ON public.seedream5_image_generations(user_uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_image_generations_uuid ON public.seedream5_image_generations(uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_image_generations_kie_task_id ON public.seedream5_image_generations(kie_task_id);
CREATE INDEX IF NOT EXISTS idx_seedream5_image_generations_status ON public.seedream5_image_generations(status);

CREATE INDEX IF NOT EXISTS idx_seedream5_orders_user_uuid ON public.seedream5_orders(user_uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_orders_user_email ON public.seedream5_orders(user_email);
CREATE INDEX IF NOT EXISTS idx_seedream5_orders_order_no ON public.seedream5_orders(order_no);
CREATE INDEX IF NOT EXISTS idx_seedream5_orders_status ON public.seedream5_orders(status);
CREATE INDEX IF NOT EXISTS idx_seedream5_orders_paid_email ON public.seedream5_orders(paid_email);
CREATE INDEX IF NOT EXISTS idx_seedream5_orders_stripe_session_id ON public.seedream5_orders(stripe_session_id);

CREATE INDEX IF NOT EXISTS idx_seedream5_posts_uuid ON public.seedream5_posts(uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_posts_slug ON public.seedream5_posts(slug);
CREATE INDEX IF NOT EXISTS idx_seedream5_posts_locale ON public.seedream5_posts(locale);
CREATE INDEX IF NOT EXISTS idx_seedream5_posts_status ON public.seedream5_posts(status);

CREATE INDEX IF NOT EXISTS idx_seedream5_users_uuid ON public.seedream5_users(uuid);
CREATE INDEX IF NOT EXISTS idx_seedream5_users_email ON public.seedream5_users(email);
CREATE INDEX IF NOT EXISTS idx_seedream5_users_invite_code ON public.seedream5_users(invite_code);
CREATE INDEX IF NOT EXISTS idx_seedream5_users_signin_provider ON public.seedream5_users(signin_provider);
CREATE INDEX IF NOT EXISTS idx_seedream5_users_signin_openid ON public.seedream5_users(signin_openid);

-- 添加唯一约束（如果原表有的话）
-- users 表的 email + signin_provider 唯一约束（根据代码中的 UNIQUE (email, signin_provider)）
CREATE UNIQUE INDEX IF NOT EXISTS idx_seedream5_users_email_provider_unique 
ON public.seedream5_users(email, signin_provider) 
WHERE signin_provider IS NOT NULL;

