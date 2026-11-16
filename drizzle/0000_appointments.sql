CREATE TABLE appointments (
  id TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  service TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX appointments_day_start ON appointments(day, start_min);
