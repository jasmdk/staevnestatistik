<?php
declare(strict_types=1);

require_once __DIR__ . '/i18n.php';

/** Fejl der oversættes til JSON-svar med statuskode. */
final class ApiError extends Exception
{
    public function __construct(public int $status, public string $errorCode, string $message, public array $extra = [])
    {
        parent::__construct($message);
    }
}

function fail(int $status, string $code, string $message, array $extra = []): never
{
    throw new ApiError($status, $code, tr($message), $extra);
}

const SS_JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE;

function ss_json(mixed $v): string
{
    $s = json_encode($v, SS_JSON_FLAGS);
    return $s === false ? 'null' : $s;
}

function send_json(mixed $data, int $status = 200): never
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo ss_json($data);
    exit;
}

/**
 * Indlæs ss-shared/config.php (cachet). Hvis SS_APP_DIR er defineret og appen har sin egen config.php,
 * lægges den over den fælles (fx base_path eller cookie_path for den enkelte app).
 */
function cfg(): array
{
    static $c = null;
    if ($c === null) {
        $f = dirname(__DIR__) . '/config.php';
        if (!is_file($f)) {
            fail(500, 'server_error', 'ss-shared/config.php mangler. Kopiér ss-shared/config.sample.php til ss-shared/config.php og udfyld den.');
        }
        $c = require $f;
        if (!is_array($c)) {
            fail(500, 'server_error', 'config.php skal returnere et array.');
        }
        if (defined('SS_APP_DIR') && is_file(SS_APP_DIR . '/config.php')) {
            $app = require SS_APP_DIR . '/config.php';
            if (!is_array($app)) {
                fail(500, 'server_error', 'Appens config.php skal returnere et array.');
            }
            $c = array_replace_recursive($c, $app);
        }
    }
    return $c;
}

function cfg_dev(): bool
{
    try {
        return !empty(cfg()['dev']);
    } catch (Throwable) {
        return false;
    }
}

function base_path(): string
{
    return rtrim((string)(cfg()['base_path'] ?? ''), '/');
}

function is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    return strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

/** Absolut URL til app-mappen (med afsluttende /), bygget af request-host + base_path. */
/** Appens navn i mails (sættes med SS_APP_NAME i appens api/index.php). */
function app_name(): string
{
    return defined("SS_APP_NAME") ? (string)SS_APP_NAME : "Stævnestatistik";
}

function app_url(): string
{
    $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    if (!preg_match('/^[A-Za-z0-9.\-]+(:\d{1,5})?$/', $host)) {
        $host = 'localhost';
    }
    return (is_https() ? 'https' : 'http') . '://' . $host . base_path() . '/';
}

function now_dt(): string
{
    return gmdate('Y-m-d H:i:s');
}

function now_ms(): int
{
    return (int)round(microtime(true) * 1000);
}

function iso(?string $dt): ?string
{
    return $dt === null || $dt === '' ? null : str_replace(' ', 'T', $dt) . 'Z';
}

function valid_id(string $id): bool
{
    return (bool)preg_match('/^[a-z0-9]{6,32}$/', $id);
}

function norm_email(mixed $e): string
{
    $e = strtolower(trim((string)$e));
    if ($e === '' || strlen($e) > 190 || !filter_var($e, FILTER_VALIDATE_EMAIL)) {
        fail(400, 'bad_request', 'Ugyldig e-mailadresse.');
    }
    return $e;
}

/** Læs JSON-body som stdClass (bevarer {} vs []). Tom body giver tomt objekt. */
function read_body(): object
{
    $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($len > 2 * 1024 * 1024) {
        fail(413, 'too_large', 'Forespørgslen er for stor.');
    }
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return new stdClass();
    }
    if (strlen($raw) > 2 * 1024 * 1024) {
        fail(413, 'too_large', 'Forespørgslen er for stor.');
    }
    $v = json_decode($raw, false, 64);
    if (!is_object($v)) {
        fail(400, 'bad_request', 'Ugyldig JSON i forespørgslen.');
    }
    return $v;
}

function client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

/** var/-mappen med beskyttende .htaccess (oprettes hvis den mangler, da den er gitignoreret). */
function var_dir(): string
{
    $d = dirname(__DIR__) . '/var';
    if (!is_dir($d)) {
        @mkdir($d, 0755, true);
    }
    $h = $d . '/.htaccess';
    if (is_dir($d) && !is_file($h)) {
        @file_put_contents($h, "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n");
    }
    return $d;
}
