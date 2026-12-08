-- Wrapping paper and ribbon chosen by each player for their gift.
-- Safe to re-run: the varied defaults are only seeded when the columns are first added,
-- so a second run never overwrites wraps players already picked.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_name = 'gifts' and column_name = 'wrap_paper'
  ) then
    alter table gifts add column wrap_paper text not null default 'blue';
    alter table gifts add column if not exists wrap_ribbon text not null default 'white';
    -- Give existing gifts varied, readable defaults so the board does not show identical boxes.
    update gifts set
      wrap_paper = (array['blue','white','charcoal','sky','navy','orange'])[(id % 6) + 1],
      wrap_ribbon = (array['white','blue','orange','navy','white','white'])[(id % 6) + 1];
  end if;
end $$;

alter table gifts add column if not exists wrap_ribbon text not null default 'white';
