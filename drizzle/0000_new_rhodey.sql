CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`context_epoch` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_chat_epoch` ON `chat_messages` (`context_epoch`,`created_at`);--> statement-breakpoint
CREATE TABLE `daily_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`note_date` text NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_notes_note_date_unique` ON `daily_notes` (`note_date`);--> statement-breakpoint
CREATE TABLE `focus_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`session_date` text NOT NULL,
	`mode` text NOT NULL,
	`duration_sec` integer NOT NULL,
	`completed` integer DEFAULT 1 NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_focus_date` ON `focus_sessions` (`session_date`);--> statement-breakpoint
CREATE TABLE `memories` (
	`id` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`category` text DEFAULT 'general' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`task_date` text NOT NULL,
	`scheduled_time` text,
	`status` text DEFAULT 'todo' NOT NULL,
	`reward_claimed` integer DEFAULT 0 NOT NULL,
	`carried_from_id` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_deleted` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_tasks_date` ON `tasks` (`task_date`,`is_deleted`);--> statement-breakpoint
CREATE INDEX `idx_tasks_status` ON `tasks` (`status`,`is_deleted`);--> statement-breakpoint
CREATE TABLE `youtube_tracks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`youtube_url` text NOT NULL,
	`video_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
