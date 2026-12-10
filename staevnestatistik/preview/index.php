<?php
declare(strict_types=1);

/**
 * Serverer stats.html med Open Graph-tags (link-forhåndsvisning). .htaccess sender stats.html hertil.
 * Ligger som preview/index.php, fordi webhotellet kun tillader PHP-filer med navnet index.php.
 * Siden selv læses fra stats.html (eneste kilde). Fejl i DB/config giver generiske tags, aldrig en fejlside.
 */

ini_set('display_errors', '0');
ob_start();

define('SS_APP_DIR', dirname(__DIR__));
$app = SS_APP_DIR;
$lib = $app . '/lib/';
$shared = dirname(__DIR__, 2) . '/ss-shared/lib/';
require_once $lib . 'og.php';

$token = (string)($_GET['t'] ?? '');
$data = null;
$base = null;
try {
    require_once $shared . 'http.php';
    require_once $lib . 'stats.php';
    $base = app_url();
    if (preg_match('/^[a-f0-9]{32}$/', $token)) {
        $data = public_meet_data($token);
    }
} catch (Throwable) {
    $data = null;
}
if ($base === null) {
    $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    if (!preg_match('/^[A-Za-z0-9.\-]+(:\d{1,5})?$/', $host)) {
        $host = 'localhost';
    }
    $dir = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/'), 2)), '/');
    $https = (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') || strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
    $base = ($https ? 'https' : 'http') . '://' . $host . $dir . '/';
}

$text = og_text($data['meet'] ?? null, $data['total'] ?? null);
$url = $base . 'stats.html' . ($data !== null ? '?t=' . $token : '');
$head = og_head($text['title'], $text['description'], $url, $base . 'og-image.png');

$html = @file_get_contents($app . '/stats.html');
ob_end_clean();
if ($html === false) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Siden kunne ikke indlæses.';
    exit;
}
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
echo og_inject($html, $head);
