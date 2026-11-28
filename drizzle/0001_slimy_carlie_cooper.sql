CREATE TABLE `llm_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`preset` text NOT NULL,
	`model` text NOT NULL,
	`api_key_cipher` text NOT NULL,
	`key_hint` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`payload` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `settings_events_user` ON `settings_events` (`user_id`,`created_at`);