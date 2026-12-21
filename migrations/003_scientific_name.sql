alter table plants add column if not exists scientific_name text not null default '';

update plants
set scientific_name = case id
  when '11111111-1111-4111-8111-111111111111' then 'Monstera deliciosa'
  when '22222222-2222-4222-8222-222222222222' then 'Epipremnum aureum ''Marble Queen'''
  when '33333333-3333-4333-8333-333333333333' then 'Curio rowleyanus'
  when '44444444-4444-4444-8444-444444444444' then 'Dracaena trifasciata'
  when '55555555-5555-4555-8555-555555555555' then 'Ficus lyrata'
  when '66666666-6666-4666-8666-666666666666' then 'Zamioculcas zamiifolia'
  when '77777777-7777-4777-8777-777777777777' then 'Philodendron hederaceum ''Brasil'''
  else scientific_name
end
where is_sample = true
  and scientific_name = ''
  and id in (
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666',
    '77777777-7777-4777-8777-777777777777'
  );
