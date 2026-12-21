create table if not exists request_attempts (
  id uuid primary key,
  client_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists request_attempts_key_created_idx
  on request_attempts (client_key, created_at);
