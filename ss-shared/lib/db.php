<?php
declare(strict_types=1);

require_once __DIR__ . '/http.php';

function db_prefix(): string
{
    $p = (string)(cfg()['db']['prefix'] ?? 'ss_');
    if (!preg_match('/^[A-Za-z0-9_]{0,30}$/', $p)) {
        fail(500, 'server_error', 'Ugyldigt tabelpræfiks i config.php.');
    }
    return $p;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    $c = cfg()['db'] ?? [];
    $dsn = 'mysql:host=' . ($c['host'] ?? 'localhost') . ';port=' . (int)($c['port'] ?? 3306) . ';dbname=' . ($c['name'] ?? '') . ';charset=utf8mb4';
    $pdo = new PDO($dsn, (string)($c['user'] ?? ''), (string)($c['pass'] ?? ''), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);
    $pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
    ensure_schema($pdo);
    return $pdo;
}

/** Forbered + udfør. {p} i SQL erstattes med tabelpræfikset. */
function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare(str_replace('{p}', db_prefix(), $sql));
    $st->execute(array_values($params));
    return $st;
}

function q_all(string $sql, array $params = []): array
{
    return q($sql, $params)->fetchAll();
}

function q_row(string $sql, array $params = []): ?array
{
    $r = q($sql, $params)->fetch();
    return $r === false ? null : $r;
}

function q_val(string $sql, array $params = []): mixed
{
    $r = q($sql, $params)->fetch(PDO::FETCH_NUM);
    return $r === false ? null : $r[0];
}

/** Opret tabeller første gang (hvis users-tabellen ikke findes). */
function ensure_schema(PDO $pdo): void
{
    $p = db_prefix();
    $exists = true;
    try {
        $pdo->query("SELECT 1 FROM `{$p}users` LIMIT 1")->fetchAll();
        $pdo->query("SELECT 1 FROM `{$p}settings` LIMIT 1")->fetchAll();
    } catch (PDOException) {
        $exists = false;
    }
    if (!$exists) {
        $sql = (string)file_get_contents(dirname(__DIR__) . '/sql/schema.sql');
        $sql = preg_replace('/^\s*--.*$/m', '', $sql);
        $sql = str_replace('{p}', $p, (string)$sql);
        foreach (explode(';', $sql) as $stmt) {
            if (trim($stmt) !== '') {
                $pdo->exec($stmt);
            }
        }
    }
    migrate_schema($pdo, $p);
}

/**
 * Opgraderinger af en eksisterende database. Hver migration kører én gang; versionen gemmes i settings.
 * Nye kolonner står også i sql/schema.sql (nye installationer), derfor tjekkes om kolonnen allerede findes.
 */
const SCHEMA_VERSION = 5;
function migrate_schema(PDO $pdo, string $p): void
{
    $st = $pdo->prepare("SELECT v FROM `{$p}settings` WHERE k = 'schema_version'");
    $st->execute();
    $v = (int)($st->fetchColumn() ?: 1);
    if ($v >= SCHEMA_VERSION) {
        return;
    }
    $hasCol = function (string $table, string $col) use ($pdo, $p): bool {
        $q = $pdo->prepare('SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?');
        $q->execute([$p . $table, $col]);
        return (int)$q->fetchColumn() > 0;
    };
    if ($v < 2) {
        // v2: hvornår brugeren sidst var aktiv i appen, og hvornår vedkommende sidst ændrede noget i et stævne
        if (!$hasCol('users', 'last_seen_at')) {
            $pdo->exec("ALTER TABLE `{$p}users` ADD COLUMN `last_seen_at` DATETIME NULL AFTER `last_login_at`");
        }
        if (!$hasCol('users', 'last_change_at')) {
            $pdo->exec("ALTER TABLE `{$p}users` ADD COLUMN `last_change_at` DATETIME NULL AFTER `last_seen_at`");
        }
        $pdo->exec("UPDATE `{$p}users` u SET u.last_seen_at = (SELECT MAX(s.last_seen_at) FROM `{$p}auth_sessions` s WHERE s.user_id = u.id) WHERE u.last_seen_at IS NULL");
    }
    if ($v < 3) {
        // v3: arkiverede stævner (vises ikke i listen; ingen offentlig statistik)
        if (!$hasCol('meets', 'archived_at')) {
            $pdo->exec("ALTER TABLE `{$p}meets` ADD COLUMN `archived_at` DATETIME NULL AFTER `public_token`");
        }
    }
    if ($v < 4) {
        // v4: Stævneplan – brugerens app-rolle (parent/coach) og egne dokumenter pr. stævne
        if (!$hasCol('users', 'app_role')) {
            $pdo->exec("ALTER TABLE `{$p}users` ADD COLUMN `app_role` VARCHAR(10) NULL AFTER `is_admin`");
        }
        $pdo->exec("CREATE TABLE IF NOT EXISTS `{$p}user_docs` (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    }
    if ($v < 5) {
        // v5: brugerens sprog (da/en; NULL = følg browser/standard)
        if (!$hasCol('users', 'lang')) {
            $pdo->exec("ALTER TABLE `{$p}users` ADD COLUMN `lang` VARCHAR(5) NULL AFTER `app_role`");
        }
    }
    $pdo->prepare("INSERT INTO `{$p}settings` (k, v) VALUES ('schema_version', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)")
        ->execute([(string)SCHEMA_VERSION]);
}

/** Kør $fn i en transaktion; prøv igen ved deadlock. */
function tx(callable $fn): mixed
{
    $pdo = db();
    for ($try = 1;; $try++) {
        try {
            $pdo->beginTransaction();
            $r = $fn();
            $pdo->commit();
            return $r;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $dead = $e instanceof PDOException && in_array((string)$e->getCode(), ['40001', 'HY000'], true)
                && (str_contains($e->getMessage(), 'Deadlock') || str_contains($e->getMessage(), '1213'));
            if ($dead && $try < 4) {
                usleep(50000 * $try);
                continue;
            }
            throw $e;
        }
    }
}

/** Per-installation hemmelighed (genereres ved første brug, gemt i ss_settings). */
function install_secret(): string
{
    static $s = null;
    if ($s !== null) {
        return $s;
    }
    $v = q_val("SELECT v FROM {p}settings WHERE k='secret'");
    if (!is_string($v) || $v === '') {
        q("INSERT IGNORE INTO {p}settings (k, v) VALUES ('secret', ?)", [bin2hex(random_bytes(32))]);
        $v = (string)q_val("SELECT v FROM {p}settings WHERE k='secret'");
    }
    return $s = $v;
}

/** Næste globale server_seq. Kald inde i en transaktion (rækkelåsen holdes til commit). */
function next_seq(): int
{
    q('UPDATE {p}seq SET v = LAST_INSERT_ID(v + 1) WHERE id = 1');
    return (int)q_val('SELECT LAST_INSERT_ID()');
}

function audit(?int $userId, ?string $meetId, string $action, string $detail = ''): void
{
    q('INSERT INTO {p}audit (user_id, meet_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?)',
        [$userId, $meetId, $action, $detail, now_dt()]);
}
