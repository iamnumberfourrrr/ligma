CREATE TABLE `book` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`author` text NOT NULL,
	`genre` text NOT NULL,
	`pages` integer NOT NULL,
	`year` integer,
	`theme` text DEFAULT 'oxblood' NOT NULL,
	`description` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `book_slug_unique` ON `book` (`slug`);--> statement-breakpoint
CREATE INDEX `book_genre_idx` ON `book` (`genre`);--> statement-breakpoint
CREATE TABLE `book_thread` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`author_id` text NOT NULL,
	`title` text NOT NULL,
	`page_from` integer NOT NULL,
	`page_to` integer NOT NULL,
	`removed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `book_thread_book_idx` ON `book_thread` (`book_id`,`page_from`);--> statement-breakpoint
CREATE TABLE `challenge` (
	`id` text PRIMARY KEY NOT NULL,
	`creator_id` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`target` integer NOT NULL,
	`book_id` text,
	`club_id` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`theme` text DEFAULT 'mustard' NOT NULL,
	`description` text,
	`removed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`creator_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `challenge_ends_idx` ON `challenge` (`ends_at`);--> statement-breakpoint
CREATE INDEX `challenge_club_idx` ON `challenge` (`club_id`);--> statement-breakpoint
CREATE TABLE `challenge_participant` (
	`id` text PRIMARY KEY NOT NULL,
	`challenge_id` text NOT NULL,
	`user_id` text NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`completed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`challenge_id`) REFERENCES `challenge`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `challenge_participant_idx` ON `challenge_participant` (`challenge_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `challenge_participant_user_idx` ON `challenge_participant` (`user_id`);--> statement-breakpoint
CREATE INDEX `challenge_participant_rank_idx` ON `challenge_participant` (`challenge_id`,`progress`);--> statement-breakpoint
CREATE TABLE `club_follow` (
	`id` text PRIMARY KEY NOT NULL,
	`club_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `club_follow_idx` ON `club_follow` (`club_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `club_follow_user_idx` ON `club_follow` (`user_id`);--> statement-breakpoint
CREATE TABLE `club_post_like` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `club_post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `club_post_like_idx` ON `club_post_like` (`post_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `club_post_like_user_idx` ON `club_post_like` (`user_id`);--> statement-breakpoint
CREATE TABLE `club_tier` (
	`id` text PRIMARY KEY NOT NULL,
	`club_id` text NOT NULL,
	`name` text NOT NULL,
	`price_vnd` integer DEFAULT 0 NOT NULL,
	`perks` text DEFAULT '[]' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `club_tier_club_idx` ON `club_tier` (`club_id`,`position`);--> statement-breakpoint
CREATE TABLE `discount_code` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`code` text NOT NULL,
	`percent` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `discount_code_event_code_idx` ON `discount_code` (`event_id`,`code`);--> statement-breakpoint
CREATE TABLE `event_blast` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`channels` text NOT NULL,
	`audience` text NOT NULL,
	`message` text NOT NULL,
	`sent_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `event_blast_event_idx` ON `event_blast` (`event_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `event_blast_sender_idx` ON `event_blast` (`sender_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `event_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`user_id` text NOT NULL,
	`stars` integer NOT NULL,
	`body` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_feedback_event_user_idx` ON `event_feedback` (`event_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `event_group` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`prompt` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `event_group_event_idx` ON `event_group` (`event_id`,`position`);--> statement-breakpoint
CREATE TABLE `event_group_member` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`registration_id` text NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `event_group`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`registration_id`) REFERENCES `registration`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_group_member_idx` ON `event_group_member` (`group_id`,`registration_id`);--> statement-breakpoint
CREATE TABLE `event_view` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`day` text NOT NULL,
	`source` text DEFAULT 'link' NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_view_idx` ON `event_view` (`event_id`,`day`,`source`);--> statement-breakpoint
CREATE TABLE `poll` (
	`id` text PRIMARY KEY NOT NULL,
	`club_id` text,
	`event_id` text,
	`question` text NOT NULL,
	`open` integer DEFAULT true NOT NULL,
	`closed_at` integer,
	`winner_book_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`club_id`) REFERENCES `club`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`winner_book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `poll_club_idx` ON `poll` (`club_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `poll_event_idx` ON `poll` (`event_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `poll_option` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_id` text NOT NULL,
	`book_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`poll_id`) REFERENCES `poll`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `poll_option_idx` ON `poll_option` (`poll_id`,`book_id`);--> statement-breakpoint
CREATE TABLE `poll_vote` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_id` text NOT NULL,
	`option_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`poll_id`) REFERENCES `poll`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`option_id`) REFERENCES `poll_option`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `poll_vote_idx` ON `poll_vote` (`poll_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `poll_vote_option_idx` ON `poll_vote` (`option_id`);--> statement-breakpoint
CREATE TABLE `quote` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`user_id` text NOT NULL,
	`page` integer NOT NULL,
	`body` text NOT NULL,
	`note` text,
	`removed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `quote_book_idx` ON `quote` (`book_id`,`page`);--> statement-breakpoint
CREATE INDEX `quote_user_idx` ON `quote` (`user_id`);--> statement-breakpoint
CREATE TABLE `quote_like` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`quote_id`) REFERENCES `quote`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quote_like_idx` ON `quote_like` (`quote_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `quote_like_user_idx` ON `quote_like` (`user_id`);--> statement-breakpoint
CREATE TABLE `quote_save` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`quote_id`) REFERENCES `quote`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quote_save_idx` ON `quote_save` (`quote_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `quote_save_user_idx` ON `quote_save` (`user_id`);--> statement-breakpoint
CREATE TABLE `reading_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`book_id` text NOT NULL,
	`day` text NOT NULL,
	`pages` integer DEFAULT 0 NOT NULL,
	`page_reached` integer DEFAULT 0 NOT NULL,
	`minutes` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reading_log_user_day_idx` ON `reading_log` (`user_id`,`day`);--> statement-breakpoint
CREATE INDEX `reading_log_book_idx` ON `reading_log` (`book_id`);--> statement-breakpoint
CREATE TABLE `shelf_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`book_id` text NOT NULL,
	`status` text NOT NULL,
	`page` integer DEFAULT 0 NOT NULL,
	`rating` integer,
	`finished_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shelf_entry_user_book_idx` ON `shelf_entry` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `shelf_entry_book_idx` ON `shelf_entry` (`book_id`,`status`);--> statement-breakpoint
CREATE TABLE `swap_listing` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`condition` text,
	`city` text,
	`note` text,
	`pickup_event_id` text,
	`status` text DEFAULT 'open' NOT NULL,
	`borrower_id` text,
	`due_at` integer,
	`removed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pickup_event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`borrower_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `swap_listing_status_idx` ON `swap_listing` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `swap_listing_owner_idx` ON `swap_listing` (`owner_id`);--> statement-breakpoint
CREATE INDEX `swap_listing_book_idx` ON `swap_listing` (`book_id`);--> statement-breakpoint
CREATE TABLE `swap_request` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`user_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `swap_listing`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `swap_request_idx` ON `swap_request` (`listing_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `swap_request_user_idx` ON `swap_request` (`user_id`);--> statement-breakpoint
CREATE TABLE `thread_reply` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`author_id` text NOT NULL,
	`body` text NOT NULL,
	`removed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `book_thread`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `thread_reply_thread_idx` ON `thread_reply` (`thread_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ticket_type` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`name` text NOT NULL,
	`price_vnd` integer DEFAULT 0 NOT NULL,
	`group_size` integer DEFAULT 1 NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ticket_type_event_idx` ON `ticket_type` (`event_id`,`position`);--> statement-breakpoint
CREATE TABLE `user_badge` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`badge` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_badge_idx` ON `user_badge` (`user_id`,`badge`);--> statement-breakpoint
PRAGMA defer_foreign_keys=on;--> statement-breakpoint
CREATE TABLE `__new_registration` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`user_id` text,
	`guest_name` text,
	`guest_email` text,
	`status` text NOT NULL,
	`ticket_type_id` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	`payment_state` text DEFAULT 'free' NOT NULL,
	`payment_method` text,
	`receipt_key` text,
	`amount_vnd` integer DEFAULT 0 NOT NULL,
	`discount_code` text,
	`discount_percent` integer,
	`source` text,
	`ticket_token` text,
	`checked_in_at` integer,
	`no_show` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ticket_type_id`) REFERENCES `ticket_type`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_registration`("id", "event_id", "user_id", "status", "ticket_token", "no_show", "created_at", "updated_at") SELECT "id", "event_id", "user_id", "status", lower(hex(randomblob(16))), "no_show", "created_at", "updated_at" FROM `registration`;--> statement-breakpoint
DROP TABLE `registration`;--> statement-breakpoint
ALTER TABLE `__new_registration` RENAME TO `registration`;--> statement-breakpoint
PRAGMA defer_foreign_keys=off;--> statement-breakpoint
CREATE UNIQUE INDEX `registration_event_user_idx` ON `registration` (`event_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `registration_event_guest_idx` ON `registration` (`event_id`,`guest_email`);--> statement-breakpoint
CREATE UNIQUE INDEX `registration_ticket_token_idx` ON `registration` (`ticket_token`);--> statement-breakpoint
CREATE INDEX `registration_user_idx` ON `registration` (`user_id`);--> statement-breakpoint
ALTER TABLE `club` ADD `genre` text;--> statement-breakpoint
ALTER TABLE `club` ADD `city` text;--> statement-breakpoint
ALTER TABLE `club` ADD `theme` text DEFAULT 'teal' NOT NULL;--> statement-breakpoint
ALTER TABLE `club` ADD `schedule` text;--> statement-breakpoint
ALTER TABLE `club` ADD `venue` text;--> statement-breakpoint
ALTER TABLE `club` ADD `rules` text;--> statement-breakpoint
ALTER TABLE `club` ADD `current_book_id` text REFERENCES book(id);--> statement-breakpoint
ALTER TABLE `club` ADD `join_approval` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `club` ADD `response_minutes` integer;--> statement-breakpoint
ALTER TABLE `club` ADD `on_time_percent` integer;--> statement-breakpoint
ALTER TABLE `club_member` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `club_member` ADD `tier_id` text REFERENCES club_tier(id);--> statement-breakpoint
ALTER TABLE `club_post` ADD `theme` text;--> statement-breakpoint
ALTER TABLE `conversation` ADD `pinned_note` text;--> statement-breakpoint
ALTER TABLE `event` ADD `city` text;--> statement-breakpoint
ALTER TABLE `event` ADD `format` text DEFAULT 'silent' NOT NULL;--> statement-breakpoint
ALTER TABLE `event` ADD `book_id` text REFERENCES book(id);--> statement-breakpoint
ALTER TABLE `event` ADD `page_from` integer;--> statement-breakpoint
ALTER TABLE `event` ADD `page_to` integer;--> statement-breakpoint
ALTER TABLE `event` ADD `online_kind` text;--> statement-breakpoint
ALTER TABLE `event` ADD `online_url` text;--> statement-breakpoint
ALTER TABLE `event` ADD `theme` text;--> statement-breakpoint
ALTER TABLE `event` ADD `waitlist_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `event` ADD `show_guests` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `event` ADD `price_max_vnd` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `event` ADD `cost_breakdown` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `event` ADD `bring` text;--> statement-breakpoint
ALTER TABLE `event` ADD `cancellation_policy` text;--> statement-breakpoint
ALTER TABLE `event` ADD `integrations` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `event` ADD `view_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `event_book_idx` ON `event` (`book_id`);--> statement-breakpoint
ALTER TABLE `notification` ADD `body` text;--> statement-breakpoint
ALTER TABLE `notification` ADD `link` text;--> statement-breakpoint
ALTER TABLE `user` ADD `notify_push` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `notify_sms` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `notify_zalo` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `city` text;--> statement-breakpoint
ALTER TABLE `user` ADD `avatar_hue` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `yearly_goal` integer DEFAULT 12 NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `reader_points` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `streak` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `last_log_day` text;--> statement-breakpoint
ALTER TABLE `user` ADD `plan` text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `org_plan` text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `guide_dismissed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `bank_bin` text;--> statement-breakpoint
ALTER TABLE `user` ADD `bank_name` text;--> statement-breakpoint
ALTER TABLE `user` ADD `bank_account_number` text;--> statement-breakpoint
ALTER TABLE `user` ADD `bank_account_name` text;--> statement-breakpoint
ALTER TABLE `user` ADD `host_response_minutes` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `host_on_time_percent` integer;