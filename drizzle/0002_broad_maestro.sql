CREATE TABLE `club` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`avatar_key` text,
	`cover_key` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `club_slug_unique` ON `club` (`slug`);--> statement-breakpoint
CREATE INDEX `club_owner_idx` ON `club` (`owner_id`);--> statement-breakpoint
CREATE TABLE `club_member` (
	`id` text PRIMARY KEY NOT NULL,
	`club_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `club_member_club_user_idx` ON `club_member` (`club_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `club_member_user_idx` ON `club_member` (`user_id`);--> statement-breakpoint
CREATE TABLE `club_photo` (
	`id` text PRIMARY KEY NOT NULL,
	`club_id` text NOT NULL,
	`uploader_id` text NOT NULL,
	`post_id` text,
	`image_key` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`uploader_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`post_id`) REFERENCES `club_post`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `club_photo_club_idx` ON `club_photo` (`club_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `club_post` (
	`id` text PRIMARY KEY NOT NULL,
	`club_id` text NOT NULL,
	`author_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `club_post_club_idx` ON `club_post` (`club_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `event` ADD `club_id` text REFERENCES club(id);--> statement-breakpoint
CREATE INDEX `event_club_idx` ON `event` (`club_id`);