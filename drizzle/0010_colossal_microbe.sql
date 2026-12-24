ALTER TABLE `registration` ADD `reminder_emailed_at` integer;--> statement-breakpoint
ALTER TABLE `registration` ADD `reminder_attempts` integer DEFAULT 0 NOT NULL;