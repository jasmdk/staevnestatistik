-- Stævnestatistik – skema. {p} erstattes med tabelpræfikset fra config.php.
-- Alle tabeller: InnoDB, utf8mb4. Kan køres flere gange (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS `{p}users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(190) NOT NULL,
  `name` VARCHAR(120) NOT NULL DEFAULT '',
  `club` VARCHAR(120) NOT NULL DEFAULT '',
  `is_admin` TINYINT(1) NOT NULL DEFAULT 0,
  `app_role` VARCHAR(10) NULL,
  `lang` VARCHAR(5) NULL,
  `created_at` DATETIME NOT NULL,
  `last_login_at` DATETIME NULL,
  `last_seen_at` DATETIME NULL,
  `last_change_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}login_codes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(190) NOT NULL,
  `code_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL,
  `attempts` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL,
  `ip` VARCHAR(45) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  KEY `ix_email` (`email`, `created_at`),
  KEY `ix_ip` (`ip`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}auth_sessions` (
  `id` CHAR(64) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `last_seen_at` DATETIME NOT NULL,
  `user_agent` VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  KEY `ix_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}meets` (
  `id` VARCHAR(32) NOT NULL,
  `owner_id` INT UNSIGNED NOT NULL,
  `meta` LONGTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL DEFAULT 0,
  `deleted_at` DATETIME NULL,
  `deleted_by` INT UNSIGNED NULL,
  `public_token` CHAR(32) NULL,
  `archived_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_public_token` (`public_token`),
  KEY `ix_owner` (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}meet_access` (
  `meet_id` VARCHAR(32) NOT NULL,
  `email` VARCHAR(190) NOT NULL,
  `user_id` INT UNSIGNED NULL,
  `invited_by` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL,
  PRIMARY KEY (`meet_id`, `email`),
  KEY `ix_email` (`email`),
  KEY `ix_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}sessions` (
  `meet_id` VARCHAR(32) NOT NULL,
  `id` VARCHAR(32) NOT NULL,
  `data` LONGTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`meet_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}records` (
  `meet_id` VARCHAR(32) NOT NULL,
  `id` VARCHAR(32) NOT NULL,
  `data` LONGTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL DEFAULT 0,
  `server_seq` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`meet_id`, `id`),
  KEY `ix_seq` (`meet_id`, `server_seq`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stævneplan: brugerens egne dokumenter pr. stævne (favoritter, planer, indstillinger). data = {"fields":{navn:{v,t}}}.
CREATE TABLE IF NOT EXISTS `{p}user_docs` (
  `meet_id` VARCHAR(32) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `id` VARCHAR(120) NOT NULL,
  `kind` VARCHAR(10) NOT NULL,
  `data` LONGTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL DEFAULT 0,
  `server_seq` BIGINT NOT NULL DEFAULT 0,
  `deleted` TINYINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`meet_id`, `user_id`, `id`),
  KEY `ix_seq` (`meet_id`, `user_id`, `server_seq`),
  KEY `ix_kind` (`meet_id`, `kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}audit` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NULL,
  `meet_id` VARCHAR(32) NULL,
  `action` VARCHAR(40) NOT NULL,
  `detail` TEXT NULL,
  `created_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_meet` (`meet_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{p}seq` (
  `id` TINYINT UNSIGNED NOT NULL,
  `v` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ekstra tabel (ikke i API.md): installationens hemmeligheder (salt til kode-hash) og en låse-række.
CREATE TABLE IF NOT EXISTS `{p}settings` (
  `k` VARCHAR(64) NOT NULL,
  `v` TEXT NOT NULL,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `{p}seq` (`id`, `v`) VALUES (1, 0);
INSERT IGNORE INTO `{p}settings` (`k`, `v`) VALUES ('lock_users', '1');
