CREATE TABLE booking_attempts (
  client_key TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX booking_attempts_expiry ON booking_attempts(expires_at);
--> statement-breakpoint
CREATE INDEX appointments_phone_day ON appointments(phone, day);
