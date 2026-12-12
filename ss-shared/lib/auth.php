<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/mail.php';

const SS_COOKIE = 'ss_auth';

function code_hash(string $email, string $code): string
{
    return hash('sha256', install_secret() . '|' . $email . '|' . $code);
}

/** Cookie-sti: cookie_path fra config hvis sat (fx '/' til fælles login), ellers appens base_path (eller '/'). */
function auth_cookie_path(): string
{
    $cp = cfg()['cookie_path'] ?? '';
    if (is_string($cp) && $cp !== '') {
        return $cp;
    }
    $bp = base_path();
    return $bp === '' ? '/' : $bp;
}

function set_auth_cookie(string $value, int $expires): void
{
    setcookie(SS_COOKIE, $value, [
        'expires' => $expires,
        'path' => auth_cookie_path(),
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function user_json(array $u): array
{
    return [
        'id' => (int)$u['id'],
        'email' => $u['email'],
        'name' => $u['name'],
        'club' => $u['club'],
        'isAdmin' => (bool)$u['is_admin'],
        'app_role' => $u['app_role'] ?? null,
        'lang' => $u['lang'] ?? null,
        'needsProfile' => trim((string)$u['name']) === '' || trim((string)$u['club']) === '',
    ];
}

/** POST auth/request */
function h_auth_request(): never
{
    $b = read_body();
    $email = norm_email($b->email ?? '');
    $ip = client_ip();
    $since = gmdate('Y-m-d H:i:s', time() - 3600);
    if ((int)q_val('SELECT COUNT(*) FROM {p}login_codes WHERE email = ? AND created_at > ?', [$email, $since]) >= 5
        || (int)q_val('SELECT COUNT(*) FROM {p}login_codes WHERE ip = ? AND created_at > ?', [$ip, $since]) >= 20) {
        fail(429, 'rate_limited', 'For mange forsøg. Prøv igen om lidt.');
    }
    $code = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    q('INSERT INTO {p}login_codes (email, code_hash, expires_at, attempts, created_at, ip) VALUES (?, ?, ?, 0, ?, ?)',
        [$email, code_hash($email, $code), gmdate('Y-m-d H:i:s', time() + 900), now_dt(), $ip]);
    if (random_int(1, 50) === 1) { // sporadisk oprydning
        q('DELETE FROM {p}login_codes WHERE created_at < ?', [gmdate('Y-m-d H:i:s', time() - 86400)]);
        q('DELETE FROM {p}auth_sessions WHERE expires_at < ?', [now_dt()]);
    }
    // Mailens sprog: brugerens gemte sprog, ellers forespørgslens (X-SS-Lang)
    $lang = q_val('SELECT lang FROM {p}users WHERE email = ?', [$email]);
    mail_login_code($email, $code, is_string($lang) && lang_valid($lang) ? $lang : req_lang());
    $out = ['ok' => true];
    if ((cfg()['mail']['mode'] ?? 'log') === 'log') {
        $out['devCode'] = $code;
    }
    send_json($out);
}

/** POST auth/verify */
function h_auth_verify(): never
{
    $b = read_body();
    $email = norm_email($b->email ?? '');
    $code = preg_replace('/\s+/', '', (string)($b->code ?? ''));
    if (!preg_match('/^\d{6}$/', (string)$code)) {
        fail(400, 'bad_request', 'Koden skal være 6 cifre.');
    }
    $now = now_dt();
    $row = q_row('SELECT id, code_hash, attempts FROM {p}login_codes WHERE email = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1', [$email, $now]);
    if (!$row) {
        fail(400, 'bad_request', 'Koden er ugyldig eller udløbet. Bed om en ny kode.');
    }
    if ((int)$row['attempts'] >= 5) {
        fail(429, 'rate_limited', 'For mange forkerte forsøg. Bed om en ny kode.');
    }
    // Tæl forsøget først (atomisk), så parallelle gæt ikke kan snyde grænsen.
    $upd = q('UPDATE {p}login_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < 5', [$row['id']]);
    if ($upd->rowCount() !== 1) {
        fail(429, 'rate_limited', 'For mange forkerte forsøg. Bed om en ny kode.');
    }
    if (!hash_equals((string)$row['code_hash'], code_hash($email, (string)$code))) {
        fail(400, 'bad_request', 'Forkert kode.');
    }
    // Engangsbrug: kun ét kald kan markere koden som brugt.
    $use = q('UPDATE {p}login_codes SET used_at = ? WHERE id = ? AND used_at IS NULL', [$now, $row['id']]);
    if ($use->rowCount() !== 1) {
        fail(400, 'bad_request', 'Koden er allerede brugt.');
    }

    $user = tx(function () use ($email, $now) {
        q("SELECT v FROM {p}settings WHERE k = 'lock_users' FOR UPDATE"); // mutex: første bruger bliver kun admin ét sted
        $u = q_row('SELECT * FROM {p}users WHERE email = ? FOR UPDATE', [$email]);
        if (!$u) {
            $isAdmin = (int)q_val('SELECT COUNT(*) FROM {p}users') === 0 ? 1 : 0;
            q('INSERT INTO {p}users (email, name, club, is_admin, created_at, last_login_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [$email, '', '', $isAdmin, $now, $now, $now]);
            $u = q_row('SELECT * FROM {p}users WHERE email = ?', [$email]);
        } else {
            q('UPDATE {p}users SET last_login_at = ?, last_seen_at = ? WHERE id = ?', [$now, $now, $u['id']]);
        }
        q('UPDATE {p}meet_access SET user_id = ? WHERE email = ? AND user_id IS NULL', [$u['id'], $email]);
        return $u;
    });

    $token = bin2hex(random_bytes(32));
    $days = max(1, (int)(cfg()['session_days'] ?? 60));
    $exp = time() + $days * 86400;
    q('INSERT INTO {p}auth_sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
        [hash('sha256', $token), $user['id'], $now, gmdate('Y-m-d H:i:s', $exp), $now, substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255)]);
    set_auth_cookie($token, $exp);
    audit((int)$user['id'], null, 'login', $email);
    send_json(['user' => user_json(q_row('SELECT * FROM {p}users WHERE id = ?', [$user['id']]))]);
}

/** Aktuel bruger eller null. */
function current_user(): ?array
{
    static $cache = false;
    if ($cache !== false) {
        return $cache;
    }
    $tok = (string)($_COOKIE[SS_COOKIE] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $tok)) {
        return $cache = null;
    }
    $now = now_dt();
    $row = q_row('SELECT u.*, s.last_seen_at AS _seen FROM {p}auth_sessions s JOIN {p}users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?',
        [hash('sha256', $tok), $now]);
    if (!$row) {
        return $cache = null;
    }
    if (strtotime($row['_seen'] . ' UTC') < time() - 600) {
        // "Sidst aktiv" opdateres højst hvert 10. minut (både på sessionen og brugeren)
        q('UPDATE {p}auth_sessions SET last_seen_at = ? WHERE id = ?', [$now, hash('sha256', $tok)]);
        q('UPDATE {p}users SET last_seen_at = ? WHERE id = ?', [$now, $row['id']]);
    }
    unset($row['_seen']);
    return $cache = $row;
}

function require_user(): array
{
    $u = current_user();
    if (!$u) {
        fail(401, 'login_required', 'Du skal logge ind.');
    }
    return $u;
}

function require_admin(): array
{
    $u = require_user();
    if (!(int)$u['is_admin']) {
        fail(403, 'forbidden', 'Kun administratorer har adgang.');
    }
    return $u;
}

function h_auth_logout(): never
{
    $tok = (string)($_COOKIE[SS_COOKIE] ?? '');
    if (preg_match('/^[a-f0-9]{64}$/', $tok)) {
        q('DELETE FROM {p}auth_sessions WHERE id = ?', [hash('sha256', $tok)]);
    }
    set_auth_cookie('', time() - 86400);
    send_json(['ok' => true]);
}

function h_me_get(): never
{
    send_json(['user' => user_json(require_user())]);
}

function h_me_put(): never
{
    $u = require_user();
    $b = read_body();
    $hasLang = property_exists($b, 'lang');
    $lang = $hasLang ? $b->lang : null;
    if ($hasLang && !lang_valid($lang)) {
        fail(400, 'bad_request', 'lang skal være da, en eller null.');
    }
    // Kun sprog (uden navn/klub): ændrer kun lang, kræver at profilen allerede er udfyldt
    $langOnly = $hasLang && !property_exists($b, 'name') && !property_exists($b, 'club')
        && trim((string)$u['name']) !== '' && trim((string)$u['club']) !== '';
    if ($langOnly) {
        q('UPDATE {p}users SET lang = ? WHERE id = ?', [$lang, $u['id']]);
        send_json(['user' => user_json(q_row('SELECT * FROM {p}users WHERE id = ?', [$u['id']]))]);
    }
    $name = trim((string)($b->name ?? ''));
    $club = trim((string)($b->club ?? ''));
    if ($name === '' || $club === '') {
        fail(400, 'bad_request', 'Navn og klub skal udfyldes.');
    }
    q('UPDATE {p}users SET name = ?, club = ? WHERE id = ?', [mb_substr($name, 0, 120), mb_substr($club, 0, 120), $u['id']]);
    if ($hasLang) {
        q('UPDATE {p}users SET lang = ? WHERE id = ?', [$lang, $u['id']]);
    }
    // Valgfri app-rolle (bruges af Stævneplan; Stævnestatistik sender den ikke). null/'' fjerner rollen.
    if (property_exists($b, 'app_role')) {
        $role = $b->app_role;
        if ($role === null || $role === '') {
            $role = null;
        } elseif (!is_string($role) || !in_array($role, ['parent', 'coach'], true)) {
            fail(400, 'bad_request', 'app_role skal være parent eller coach.');
        }
        q('UPDATE {p}users SET app_role = ? WHERE id = ?', [$role, $u['id']]);
    }
    send_json(['user' => user_json(q_row('SELECT * FROM {p}users WHERE id = ?', [$u['id']]))]);
}
