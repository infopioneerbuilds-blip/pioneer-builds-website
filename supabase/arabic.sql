-- Arabic support: one extra column per translatable field. Safe to run more than once.
alter table public.categories
  add column if not exists name_ar text,
  add column if not exists tagline_ar text,
  add column if not exists description_ar text,
  add column if not exists seo_title_ar text,
  add column if not exists seo_description_ar text;

alter table public.products
  add column if not exists name_ar text,
  add column if not exists spec_ar text,
  add column if not exists description_ar text,
  add column if not exists specs_ar jsonb not null default '[]'::jsonb,
  add column if not exists seo_title_ar text,
  add column if not exists seo_description_ar text;
