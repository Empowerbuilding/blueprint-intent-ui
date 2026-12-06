-- Sheet notes (Michael 2026-12-06, relayed by Blueprint): designers review a project
-- sheet-by-sheet (A100.2 site, A101.1 plans, A104 elevations, A108 sections...). Their
-- redline/cleanup comments now attach directly to the sheet they are about, so the
-- Sheet cards on the board can display them. Rows keep room_id = the project's HOUSE
-- row when one exists (house-level for the contract, editable on the House card);
-- sheet_code is uppercased at entry and matched against the card's sheet numbers.
alter table intent_decisions add column if not exists sheet_code text;
