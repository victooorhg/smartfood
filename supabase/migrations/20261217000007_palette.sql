-- SmartFood — 0007: nova paleta padrão (vermelho, vinho, dourado e creme)
alter table public.events
  alter column color_primary set default '#C62828',
  alter column color_dark set default '#4A0D0F',
  alter column color_accent set default '#F5B027',
  alter column color_background set default '#FFF4E2';
alter table public.events alter column board_bg set default '#2A0607';
