ALTER TABLE `book` ADD `cover_key` text;--> statement-breakpoint
ALTER TABLE `book` ADD `added_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `book` ADD `match_key` text;--> statement-breakpoint
ALTER TABLE `book` ADD `removed_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `book_match_key_idx` ON `book` (`match_key`);--> statement-breakpoint
-- The starting catalogue gets its duplicate-check keys (bookMatchKey in src/lib/book-entry.ts).
UPDATE `book` SET `match_key` = 'truyen kieu|du nguyen' WHERE `id` = 'b1';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'so do|phung trong vu' WHERE `id` = 'b2';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'noi buon chien tranh|bao ninh' WHERE `id` = 'b3';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'cho toi xin mot ve di tuoi tho|anh nguyen nhat' WHERE `id` = 'b4';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'tram nam co don|gabriel garcia marquez' WHERE `id` = 'b5';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'rung na uy|haruki murakami' WHERE `id` = 'b6';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'kieu hanh va dinh kien|austen jane' WHERE `id` = 'b7';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'nha gia kim|coelho paulo' WHERE `id` = 'b8';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'sapiens luoc su loai nguoi|harari noah yuval' WHERE `id` = 'b9';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'tu duy nhanh va cham|daniel kahneman' WHERE `id` = 'b10';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'dac nhan tam|carnegie dale' WHERE `id` = 'b11';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'atomic habits|clear james' WHERE `id` = 'b12';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'hoang tu be|antoine de exupery saint' WHERE `id` = 'b13';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'de men phieu luu ky|hoai to' WHERE `id` = 'b14';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'lua thieng|can huy' WHERE `id` = 'b15';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'nguoi dua dieu|hosseini khaled' WHERE `id` = 'b16';--> statement-breakpoint
UPDATE `book` SET `match_key` = 'dat rung phuong nam|doan gioi' WHERE `id` = 'b17';
