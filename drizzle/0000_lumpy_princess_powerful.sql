CREATE TABLE `issue_events` (
	`id` text PRIMARY KEY NOT NULL,
	`review_id` text NOT NULL,
	`issue_id` text,
	`type` text NOT NULL,
	`payload` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_review` ON `issue_events` (`review_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `issues` (
	`id` text PRIMARY KEY NOT NULL,
	`review_id` text NOT NULL,
	`job_id` text NOT NULL,
	`block_id` text NOT NULL,
	`quote` text NOT NULL,
	`quote_norm` text NOT NULL,
	`quote_start` integer NOT NULL,
	`quote_end` integer NOT NULL,
	`category` text NOT NULL,
	`severity` text NOT NULL,
	`reason` text NOT NULL,
	`suggestion` text NOT NULL,
	`confidence` real,
	`decision` text DEFAULT 'pending' NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`job_id`) REFERENCES `review_jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "issues_category_check" CHECK("issues"."category" in ('vague','conflict','missing_acceptance','untestable','missing_edge')),
	CONSTRAINT "issues_severity_check" CHECK("issues"."severity" in ('high','medium','low')),
	CONSTRAINT "issues_decision_check" CHECK("issues"."decision" in ('pending','accepted','ignored'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issues_dedup` ON `issues` (`review_id`,`block_id`,`category`,`quote_norm`);--> statement-breakpoint
CREATE INDEX `issues_review` ON `issues` (`review_id`,`block_id`);--> statement-breakpoint
CREATE TABLE `review_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`review_id` text NOT NULL,
	`status` text NOT NULL,
	`run_no` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`progress_done` integer DEFAULT 0 NOT NULL,
	`progress_total` integer DEFAULT 0 NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`error_code` text,
	`error_message` text,
	`locked_at` integer,
	`run_after` integer DEFAULT 0 NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`input_tokens` integer,
	`output_tokens` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "jobs_status_check" CHECK("review_jobs"."status" in ('queued','running','succeeded','failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_one_active` ON `review_jobs` (`review_id`) WHERE "review_jobs"."status" in ('queued','running');--> statement-breakpoint
CREATE INDEX `jobs_queue` ON `review_jobs` (`status`,`run_after`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`source_text` text NOT NULL,
	`source_hash` text NOT NULL,
	`char_count` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "reviews_status_check" CHECK("reviews"."status" in ('draft','queued','running','succeeded','failed'))
);
--> statement-breakpoint
CREATE INDEX `reviews_user_time` ON `reviews` (`user_id`,`created_at`);