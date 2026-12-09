-- =========================================================================
-- PACKED BY DOLYN GHANA — SUPABASE CLOUD DATABASE SCHEMA
-- Run this in your Supabase Project Dashboard -> SQL Editor -> Run
-- Safe to run multiple times (idempotent).
-- =========================================================================
--
-- SECURITY MODEL
-- ---------------
-- * The storefront uses the public anon key and may only READ the catalog
--   (products, categories, coupons, media, site content) and INSERT a
--   *pending* order as an offline fallback.
-- * All management writes require a signed-in Supabase Auth user
--   (role = authenticated). Create ONE owner account in
--   Authentication -> Users and DISABLE public sign-ups
--   (Authentication -> Providers -> Email -> "Allow new users to sign up" OFF).
-- * Paid orders are created server-side by /api/place-order using the
--   service-role key AFTER the Paystack payment is verified. The anon role can
--   never write an order with payment_status = 'Paid'.
-- * Customer orders are only readable by authenticated (admin) users.
-- =========================================================================

-- 1. Orders Table
CREATE TABLE IF NOT EXISTS public.orders (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT NOW()::text,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT,
    delivery_region TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    delivery_type TEXT NOT NULL,
    preferred_delivery_date TEXT,
    preferred_delivery_time TEXT,
    delivery_fee NUMERIC NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL,
    payment_ref TEXT,
    momo_number TEXT,
    payment_status TEXT NOT NULL DEFAULT 'Pending',
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    discount NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'New',
    custom_notes TEXT,
    tracking_number TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS orders_payment_ref_unique
    ON public.orders (payment_ref)
    WHERE payment_ref IS NOT NULL;

-- 2. Products Table
CREATE TABLE IF NOT EXISTS public.products (
    id BIGINT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    price TEXT NOT NULL,
    numeric_price NUMERIC NOT NULL DEFAULT 0,
    original_price TEXT,
    rating NUMERIC DEFAULT 5.0,
    review_count INTEGER DEFAULT 0,
    badges TEXT[] DEFAULT '{}',
    image TEXT NOT NULL,
    description TEXT,
    sku TEXT,
    in_stock BOOLEAN DEFAULT TRUE,
    is_pre_order BOOLEAN DEFAULT FALSE,
    stock_count INTEGER DEFAULT 50,
    sizes TEXT[] DEFAULT '{}',
    varieties TEXT[] DEFAULT '{}',
    is_customizable BOOLEAN DEFAULT FALSE,
    customization_options TEXT[] DEFAULT '{}',
    is_drug_or_healthcare BOOLEAN DEFAULT FALSE,
    dosage_or_usage TEXT,
    ingredients TEXT,
    is_flash_sale BOOLEAN DEFAULT FALSE,
    flash_sale_start_date TEXT,
    flash_sale_start_time TEXT,
    flash_sale_end_date TEXT,
    flash_sale_end_time TEXT
);

-- Add any newer product columns to databases created before this update
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_pre_order BOOLEAN DEFAULT FALSE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_customizable BOOLEAN DEFAULT FALSE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS customization_options TEXT[] DEFAULT '{}';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_drug_or_healthcare BOOLEAN DEFAULT FALSE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS dosage_or_usage TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_flash_sale BOOLEAN DEFAULT FALSE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS flash_sale_start_date TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS flash_sale_start_time TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS flash_sale_end_date TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS flash_sale_end_time TEXT;

-- 3. Categories Table
CREATE TABLE IF NOT EXISTS public.categories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    count TEXT NOT NULL DEFAULT '0 Products',
    icon TEXT NOT NULL DEFAULT 'Package',
    description TEXT
);

-- 4. Coupons / Promo Codes Table
CREATE TABLE IF NOT EXISTS public.coupons (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    discount_percent NUMERIC NOT NULL DEFAULT 0,
    min_spend NUMERIC,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    description TEXT,
    usage_count INTEGER NOT NULL DEFAULT 0
);

-- 5. Media / Picture Library Table
CREATE TABLE IF NOT EXISTS public.media (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    uploaded_at TEXT NOT NULL DEFAULT NOW()::text,
    is_custom BOOLEAN DEFAULT FALSE,
    size TEXT
);

-- 6. Editable Website Content (hero slides, promo banners, about & contact)
CREATE TABLE IF NOT EXISTS public.site_content (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TEXT NOT NULL DEFAULT NOW()::text
);

-- =========================================================================
-- 7. Row Level Security (RLS) Policies
-- =========================================================================
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

-- ---- Orders -----------------------------------------------------------------
-- Remove the old, insecure wide-open policies.
DROP POLICY IF EXISTS "Public insert orders" ON public.orders;
DROP POLICY IF EXISTS "Public select orders" ON public.orders;
DROP POLICY IF EXISTS "Public update orders" ON public.orders;

-- Guests (anon) may only create a *pending* order with non-negative totals and status 'New' (offline fallback path).
-- They can never create an order that claims to be Paid or Confirmed.
DROP POLICY IF EXISTS "orders_insert_pending_only" ON public.orders;
CREATE POLICY "orders_insert_pending_only" ON public.orders
    FOR INSERT TO anon
    WITH CHECK (
        payment_status = 'Pending'
        AND status = 'New'
        AND total >= 0
        AND subtotal >= 0
        AND discount >= 0
        AND delivery_fee >= 0
    );

-- Signed-in admins may insert orders directly (e.g. during backup restoration).
DROP POLICY IF EXISTS "orders_insert_admin" ON public.orders;
CREATE POLICY "orders_insert_admin" ON public.orders
    FOR INSERT TO authenticated
    WITH CHECK (true);

-- Only signed-in admins can read, update or delete customer orders.
DROP POLICY IF EXISTS "orders_select_admin" ON public.orders;
CREATE POLICY "orders_select_admin" ON public.orders
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "orders_update_admin" ON public.orders;
CREATE POLICY "orders_update_admin" ON public.orders
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "orders_delete_admin" ON public.orders;
CREATE POLICY "orders_delete_admin" ON public.orders
    FOR DELETE TO authenticated USING (true);

-- ---- Catalog tables ---------------------------------------------------------
-- Everyone may read the catalog; only admins may change it.
DROP POLICY IF EXISTS "Public read products" ON public.products;
DROP POLICY IF EXISTS "Public manage products" ON public.products;
DROP POLICY IF EXISTS "products_public_read" ON public.products;
DROP POLICY IF EXISTS "products_admin_write" ON public.products;
CREATE POLICY "products_public_read" ON public.products
    FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "products_admin_write" ON public.products
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public manage categories" ON public.categories;
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_write" ON public.categories;
CREATE POLICY "categories_public_read" ON public.categories
    FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "categories_admin_write" ON public.categories
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public manage coupons" ON public.coupons;
DROP POLICY IF EXISTS "coupons_public_read" ON public.coupons;
DROP POLICY IF EXISTS "coupons_admin_write" ON public.coupons;
CREATE POLICY "coupons_public_read" ON public.coupons
    FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "coupons_admin_write" ON public.coupons
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public manage media" ON public.media;
DROP POLICY IF EXISTS "media_public_read" ON public.media;
DROP POLICY IF EXISTS "media_admin_write" ON public.media;
CREATE POLICY "media_public_read" ON public.media
    FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "media_admin_write" ON public.media
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public manage site content" ON public.site_content;
DROP POLICY IF EXISTS "site_content_public_read" ON public.site_content;
DROP POLICY IF EXISTS "site_content_admin_write" ON public.site_content;
CREATE POLICY "site_content_public_read" ON public.site_content
    FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "site_content_admin_write" ON public.site_content
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- =========================================================================
-- 8. Enable Supabase Realtime for instant multi-device sync
-- =========================================================================
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.coupons;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.media;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.site_content;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
