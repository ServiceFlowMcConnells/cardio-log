-- Calories from macros: a setting (default on), optional alcohol grams (7 kcal/g), and a flag for calories typed by hand.
-- foods.kcal and food_log.kcal keep the label / entered figure; the app derives 4P + 4C + 9F + 7A when reading.
alter table public.user_settings add column if not exists kcal_from text not null default 'macros' check (kcal_from in ('macros', 'labels'));
alter table public.foods add column if not exists alcohol numeric check (alcohol is null or alcohol >= 0);
alter table public.food_log add column if not exists alcohol numeric check (alcohol is null or alcohol >= 0);
alter table public.food_log add column if not exists kcal_manual boolean not null default false;
