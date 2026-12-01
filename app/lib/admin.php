<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

function admin_users_list(): array
{
    $rows = q_all('SELECT u.id, u.email, u.name, u.club, u.is_admin, u.created_at, u.last_login_at, u.last_seen_at, u.last_change_at,
        (SELECT COUNT(*) FROM {p}meets m WHERE m.owner_id = u.id AND m.deleted_at IS NULL) AS meets_created
        FROM {p}users u ORDER BY u.created_at, u.id');
    return array_map(fn($r) => [
        'id' => (int)$r['id'],
        'email' => $r['email'],
        'name' => $r['name'],
        'club' => $r['club'],
        'isAdmin' => (bool)$r['is_admin'],
        'createdAt' => iso($r['created_at']),
        'lastLoginAt' => iso($r['last_login_at']),
        'lastSeenAt' => iso($r['last_seen_at'] ?? $r['last_login_at']),
        'lastChangeAt' => iso($r['last_change_at']),
        'meetsCreated' => (int)$r['meets_created'],
    ], $rows);
}

function h_admin_users(): never
{
    require_admin();
    send_json(['users' => admin_users_list()]);
}

function h_admin_user_put(string $id): never
{
    $me = require_admin();
    if (!ctype_digit($id)) {
        fail(400, 'bad_request', 'Ugyldigt bruger-id.');
    }
    $b = read_body();
    if (!isset($b->isAdmin) || !is_bool($b->isAdmin)) {
        fail(400, 'bad_request', 'isAdmin (true/false) mangler.');
    }
    $want = $b->isAdmin ? 1 : 0;
    $uid = (int)$id;
    tx(function () use ($me, $uid, $want) {
        q("SELECT v FROM {p}settings WHERE k = 'lock_users' FOR UPDATE");
        $admins = q_all('SELECT id FROM {p}users WHERE is_admin = 1 FOR UPDATE');
        $t = q_row('SELECT id, email, is_admin FROM {p}users WHERE id = ? FOR UPDATE', [$uid]);
        if (!$t) {
            fail(404, 'not_found', 'Brugeren findes ikke.');
        }
        if ($want === 0 && (int)$t['is_admin'] === 1 && count($admins) <= 1) {
            fail(409, 'last_admin', 'Den sidste administrator kan ikke fjernes.');
        }
        if ((int)$t['is_admin'] !== $want) {
            q('UPDATE {p}users SET is_admin = ? WHERE id = ?', [$want, $uid]);
            audit((int)$me['id'], null, $want ? 'admin_on' : 'admin_off', (string)$t['email']);
        }
    });
    send_json(['users' => admin_users_list()]);
}
