<?php
declare(strict_types=1);

/**
 * Eneste PHP-indgang: router for <base_path>/api/...
 * .htaccess sender alt under api/ hertil; stien udledes af REQUEST_URI minus base_path.
 */

ini_set('display_errors', '0');
ob_start();

define('SS_APP_DIR', dirname(__DIR__));
$shared = dirname(__DIR__, 2) . '/ss-shared/lib/';
$lib = dirname(__DIR__) . '/lib/';
require_once $shared . 'http.php';
require_once $shared . 'db.php';
require_once $shared . 'auth.php';
require_once $shared . 'meets.php';
require_once $shared . 'admin.php';
require_once $lib . 'stats.php';
require_once $shared . 'import.php';

set_error_handler(function (int $no, string $str, string $file, int $line): bool {
    if (!(error_reporting() & $no)) {
        return false;
    }
    throw new ErrorException($str, 0, $no, $file, $line);
});

try {
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if ($method === 'HEAD') {
        $method = 'GET';
    }
    // Ikke parse_url(): den giver false for stier som .../mine/zz:1 (tror ':1' er en port)
    $uriPath = rawurldecode(explode('?', (string)($_SERVER['REQUEST_URI'] ?? '/'), 2)[0]);
    $prefix = base_path() . '/api/';
    if (str_starts_with($uriPath, $prefix)) {
        $path = substr($uriPath, strlen($prefix));
    } elseif (($pos = strpos($uriPath, '/api/')) !== false) {
        $path = substr($uriPath, $pos + 5); // base_path forkert sat: prøv at finde /api/
    } else {
        $path = '';
    }
    $path = trim($path, '/');
    if (str_starts_with($path, 'index.php')) {
        $path = trim(substr($path, 9), '/');
    }
    $seg = $path === '' ? [] : explode('/', $path);
    $n = count($seg);

    if ($method !== 'GET' && ($_SERVER['HTTP_X_SS'] ?? '') !== '1') {
        fail(403, 'forbidden', 'Manglende X-SS-header.');
    }
    if (!in_array($method, ['GET', 'POST', 'PUT', 'DELETE'], true)) {
        fail(405, 'bad_request', 'Metoden er ikke tilladt.');
    }

    // "Sidst ændret": enhver vellykket ændring i et stævne (meta, afsnit, registreringer, adgang, deling, sletning)
    if ($method !== 'GET' && ($seg[0] ?? '') === 'meets') {
        register_shutdown_function(function (): void {
            try {
                if (http_response_code() < 400 && ($u = current_user())) {
                    q('UPDATE {p}users SET last_change_at = ? WHERE id = ?', [now_dt(), $u['id']]);
                }
            } catch (Throwable) {
                // må aldrig ødelægge svaret
            }
        });
    }

    // ---- Konto ----
    if ($seg === ['auth', 'request'] && $method === 'POST') h_auth_request();
    if ($seg === ['auth', 'verify'] && $method === 'POST') h_auth_verify();
    if ($seg === ['auth', 'logout'] && $method === 'POST') h_auth_logout();
    if ($seg === ['me'] && $method === 'GET') h_me_get();
    if ($seg === ['me'] && $method === 'PUT') h_me_put();

    // ---- Offentlig ----
    if ($n === 2 && $seg[0] === 'public' && $method === 'GET') h_public($seg[1]);

    // ---- Import fra svømmetider.dk ----
    if ($seg === ['import', 'svommetider'] && $method === 'POST') h_import_svommetider();
    if ($seg === ['import', 'svommetider', 'file'] && $method === 'GET') h_import_svommetider_file();

    // ---- Administration ----
    if ($seg === ['admin', 'users'] && $method === 'GET') h_admin_users();
    if ($n === 3 && $seg[0] === 'admin' && $seg[1] === 'users' && $method === 'PUT') h_admin_user_put($seg[2]);

    // ---- Stævner ----
    if ($seg === ['meets'] && $method === 'GET') h_meets_list();
    if ($n >= 2 && $seg[0] === 'meets') {
        $mid = $seg[1];
        if ($n === 2) {
            if ($method === 'PUT') h_meet_put($mid);
            if ($method === 'DELETE') h_meet_delete($mid);
        } elseif ($n === 3) {
            switch ($seg[2]) {
                case 'full': if ($method === 'GET') h_meet_full($mid); break;
                case 'changes': if ($method === 'GET') h_changes($mid); break;
                case 'access':
                    if ($method === 'POST') h_access_add($mid);
                    if ($method === 'DELETE') h_access_remove($mid);
                    break;
                case 'archive': if ($method === 'PUT') h_meet_archive($mid); break;
                case 'share':
                    if ($method === 'POST') h_share_on($mid);
                    if ($method === 'DELETE') h_share_off($mid);
                    break;
            }
        } elseif ($n === 4 && $seg[2] === 'sessions') {
            if ($method === 'PUT') h_session_put($mid, $seg[3]);
            if ($method === 'DELETE') h_session_delete($mid, $seg[3]);
        } elseif ($n === 4 && $seg[2] === 'records') {
            if ($method === 'PUT') h_record_put($mid, $seg[3]);
        }
    }
    fail(404, 'not_found', 'Ukendt API-sti.');
} catch (ApiError $e) {
    send_json(array_merge(['error' => $e->errorCode, 'message' => $e->getMessage()], $e->extra), $e->status);
} catch (Throwable $e) {
    error_log('Stævnestatistik: ' . $e);
    $out = ['error' => 'server_error', 'message' => tr('Der opstod en serverfejl.')];
    if (cfg_dev()) {
        $out['detail'] = $e->getMessage();
        $out['where'] = basename($e->getFile()) . ':' . $e->getLine();
    }
    send_json($out, 500);
}
