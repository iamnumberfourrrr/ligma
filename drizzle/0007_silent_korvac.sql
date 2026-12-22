ALTER TABLE `notification` ADD `emailed_at` integer;--> statement-breakpoint
ALTER TABLE `notification` ADD `email_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `notification_email_idx` ON `notification` (`emailed_at`,`created_at`);--> statement-breakpoint
ALTER TABLE `user` ADD `email_notifications` integer DEFAULT true NOT NULL;--> statement-breakpoint
-- Notifications written before emails existed are not sent late.
UPDATE `notification` SET `emailed_at` = `created_at`;