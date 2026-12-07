-- Wrapping paper and ribbon chosen by each player for their gift.
alter table gifts add column if not exists wrap_paper text not null default 'blue';
alter table gifts add column if not exists wrap_ribbon text not null default 'white';

-- Give existing gifts varied, readable defaults so the board does not show identical boxes.
update gifts set
  wrap_paper = (array['blue','white','charcoal','sky','navy','orange'])[(id % 6) + 1],
  wrap_ribbon = (array['white','blue','orange','navy','white','white'])[(id % 6) + 1];
