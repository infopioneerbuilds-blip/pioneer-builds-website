-- Pioneer Building Materials: admin catalogue schema.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run (idempotent).

-- 1. STAFF PROFILES ---------------------------------------------------------
create table if not exists profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  role       text not null default 'none' check (role in ('none','editor','admin')),
  created_at timestamptz default now()
);

-- Every new auth user gets a profile with NO access. Promote with the SQL at the bottom.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute procedure handle_new_user();

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('editor','admin'));
$$;
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

-- 2. CATEGORIES (self-referencing tree) -------------------------------------
create table if not exists categories (
  id              uuid primary key default gen_random_uuid(),
  legacy_id       text unique,                 -- e.g. cat-01, from the old static catalogue
  parent_id       uuid references categories(id) on delete restrict,
  name            text not null,
  slug            text unique not null,
  old_slug        text,
  tagline         text,
  description     text,
  cover_image     text,
  icon            text,
  accent          text default '#b91c1c',
  is_active       boolean default true,
  sort_order      int default 0,
  seo_title       text,
  seo_description text,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);
create index if not exists idx_categories_parent on categories(parent_id);

-- 3. PRODUCTS ---------------------------------------------------------------
create table if not exists products (
  id              uuid primary key default gen_random_uuid(),
  legacy_id       text unique,                 -- e.g. pbm-sa-001
  category_id     uuid references categories(id) on delete restrict,
  name            text not null,
  slug            text unique not null,
  brand           text,
  spec            text,                        -- short line shown on cards
  description     text,                        -- rich text (sanitised HTML)
  specs           jsonb default '[]',          -- [{"label":"Size","value":"6mm"}]
  unit            text default 'Unit',
  min_order       text default '1 Unit',
  images          text[] default '{}',         -- first = main photo
  tds_url         text,                        -- technical data sheet PDF
  status          text not null default 'draft' check (status in ('draft','published','hidden')),
  is_featured     boolean default false,
  sort_order      int default 0,
  seo_title       text,
  seo_description text,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);
create index if not exists idx_products_category on products(category_id);
create index if not exists idx_products_status   on products(status);

-- 4. VARIATIONS -------------------------------------------------------------
create table if not exists variation_types (      -- reusable attribute library
  id         uuid primary key default gen_random_uuid(),
  name       text unique not null,
  "values"   text[] default '{}',
  created_at timestamptz default now()
);

create table if not exists product_variants (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references products(id) on delete cascade,
  name         text not null,                 -- "20 kg / Grey"
  sku          text unique,
  attributes   jsonb default '{}',            -- {"Size":"20 kg","Colour":"Grey"}
  image_url    text,
  availability text not null default 'in_stock' check (availability in ('in_stock','on_request','out_of_stock')),
  price        numeric(10,2),                 -- optional; null = enquiry only
  sort_order   int default 0,
  is_active    boolean default true,
  created_at   timestamptz default now()
);
create index if not exists idx_variants_product on product_variants(product_id);

-- 5. ACTIVITY LOG -----------------------------------------------------------
create table if not exists activity_log (
  id         bigserial primary key,
  user_id    uuid,
  user_email text,
  action     text,        -- create | update | delete
  entity     text,        -- category | product | variant | variation_type
  entity_id  text,
  label      text,
  created_at timestamptz default now()
);

-- updated_at touch
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists trg_cat_touch on categories;
create trigger trg_cat_touch before update on categories for each row execute procedure touch_updated_at();
drop trigger if exists trg_prod_touch on products;
create trigger trg_prod_touch before update on products for each row execute procedure touch_updated_at();

-- 6. ROW LEVEL SECURITY -----------------------------------------------------
alter table profiles         enable row level security;
alter table categories       enable row level security;
alter table products         enable row level security;
alter table variation_types  enable row level security;
alter table product_variants enable row level security;
alter table activity_log     enable row level security;

drop policy if exists "own profile read" on profiles;
create policy "own profile read" on profiles for select using (id = auth.uid() or is_admin());
drop policy if exists "admin manages profiles" on profiles;
create policy "admin manages profiles" on profiles for all using (is_admin()) with check (is_admin());

-- Public (website visitors) read only what is live
drop policy if exists "public read categories" on categories;
create policy "public read categories" on categories for select using (is_active or is_staff());
drop policy if exists "staff write categories" on categories;
create policy "staff write categories" on categories for all using (is_staff()) with check (is_staff());

drop policy if exists "public read products" on products;
create policy "public read products" on products for select using (status = 'published' or is_staff());
drop policy if exists "staff write products" on products;
create policy "staff write products" on products for all using (is_staff()) with check (is_staff());

drop policy if exists "public read variation types" on variation_types;
create policy "public read variation types" on variation_types for select using (true);
drop policy if exists "staff write variation types" on variation_types;
create policy "staff write variation types" on variation_types for all using (is_staff()) with check (is_staff());

drop policy if exists "public read variants" on product_variants;
create policy "public read variants" on product_variants for select using (
  is_staff() or (is_active and exists (select 1 from products p where p.id = product_id and p.status = 'published')));
drop policy if exists "staff write variants" on product_variants;
create policy "staff write variants" on product_variants for all using (is_staff()) with check (is_staff());

drop policy if exists "staff read log" on activity_log;
create policy "staff read log" on activity_log for select using (is_staff());
drop policy if exists "staff write log" on activity_log;
create policy "staff write log" on activity_log for insert with check (is_staff());

-- 7. IMAGE STORAGE ----------------------------------------------------------
insert into storage.buckets (id, name, public) values ('catalog', 'catalog', true)
on conflict (id) do nothing;
drop policy if exists "public read catalog files" on storage.objects;
create policy "public read catalog files" on storage.objects for select using (bucket_id = 'catalog');
drop policy if exists "staff upload catalog files" on storage.objects;
create policy "staff upload catalog files" on storage.objects for insert with check (bucket_id = 'catalog' and is_staff());
drop policy if exists "staff update catalog files" on storage.objects;
create policy "staff update catalog files" on storage.objects for update using (bucket_id = 'catalog' and is_staff());
drop policy if exists "staff delete catalog files" on storage.objects;
create policy "staff delete catalog files" on storage.objects for delete using (bucket_id = 'catalog' and is_staff());

-- 8. SEED THE ATTRIBUTE LIBRARY --------------------------------------------
insert into variation_types (name, "values") values
  ('Size',      array['6mm','8mm','10mm','12mm','16mm','20mm']),
  ('Grade',     array['Standard','Premium','Marine','Industrial']),
  ('Colour',    array['Grey','White','Black','Red','Blue','Green','Yellow']),
  ('Pack size', array['1 kg','5 kg','10 kg','20 kg','25 kg','50 kg']),
  ('Thickness', array['4mm','6mm','9mm','12mm','18mm'])
on conflict (name) do nothing;

-- 9. MAKE THE FIRST ADMIN ---------------------------------------------------
-- 1) Supabase -> Authentication -> Users -> Add user (email + password).
-- 2) Then run (replace the email):
--    update profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
