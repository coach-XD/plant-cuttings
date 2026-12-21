create table if not exists app_settings (
  key text primary key,
  value text not null
);

create table if not exists plants (
  id uuid primary key,
  name text not null,
  description text not null default '',
  cutting_limit integer,
  visible boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists plant_photos (
  id uuid primary key,
  plant_id uuid not null references plants(id) on delete cascade,
  sort_order integer not null default 0,
  is_cover boolean not null default false,
  content_type text not null,
  bytes bytea not null,
  created_at timestamptz not null default now()
);

create table if not exists cutting_requests (
  id uuid primary key,
  friend_name text not null,
  note text not null default '',
  fulfilled boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists request_items (
  id uuid primary key,
  request_id uuid not null references cutting_requests(id) on delete cascade,
  plant_id uuid not null references plants(id) on delete cascade,
  unique (request_id, plant_id)
);

create index if not exists plant_photos_plant_id_idx on plant_photos (plant_id, sort_order);
create index if not exists request_items_plant_id_idx on request_items (plant_id);
create index if not exists request_items_request_id_idx on request_items (request_id);
