<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

const LIM_SESSION = 1048576; // 1 MB
const LIM_RECORD = 16384;    // 16 KB
const LIM_META = 65536;      // 64 KB

function path_id(string $id, string $what = 'id'): string
{
    if (!valid_id($id)) {
        fail(400, 'bad_request', "Ugyldigt $what.");
    }
    return $id;
}

/** Hent stævne og kontrollér adgang. 404 hvis ukendt/slettet, 403 hvis ingen adgang. */
function meet_for(string $mid, array $u): array
{
    path_id($mid, 'stævne-id');
    $m = q_row('SELECT m.*, (m.owner_id = ? OR EXISTS (SELECT 1 FROM {p}meet_access a WHERE a.meet_id = m.id AND a.user_id = ?)) AS has_access
                FROM {p}meets m WHERE m.id = ?', [$u['id'], $u['id'], $mid]);
    if (!$m || $m['deleted_at'] !== null) {
        fail(404, 'not_found', 'Stævnet findes ikke.');
    }
    if (!(int)$m['has_access']) {
        fail(403, 'forbidden', 'Du har ikke adgang til dette stævne.');
    }
    return $m;
}

function meet_meta_out(array $m, array $u, ?string $ownerName = null): object
{
    $meta = json_decode((string)$m['meta'], false);
    if (!is_object($meta)) {
        $meta = new stdClass();
    }
    if ($ownerName === null) {
        $ownerName = (string)q_val('SELECT name FROM {p}users WHERE id = ?', [$m['owner_id']]);
    }
    $meta->id = $m['id'];
    $meta->updatedAt = (int)$m['updated_at'];
    $meta->ownerId = (int)$m['owner_id'];
    $meta->ownerName = $ownerName;
    $meta->isOwner = (int)$m['owner_id'] === (int)$u['id'];
    $meta->archived = ($m['archived_at'] ?? null) !== null;
    return $meta;
}

function access_list(string $mid): array
{
    $m = q_row('SELECT m.owner_id, u.email, u.name FROM {p}meets m JOIN {p}users u ON u.id = m.owner_id WHERE m.id = ?', [$mid]);
    $out = [];
    if ($m) {
        $out[] = ['email' => $m['email'], 'name' => $m['name'], 'userId' => (int)$m['owner_id'], 'isOwner' => true, 'pending' => false];
    }
    foreach (q_all('SELECT a.email, a.user_id, u.name FROM {p}meet_access a LEFT JOIN {p}users u ON u.id = a.user_id WHERE a.meet_id = ? ORDER BY a.created_at, a.email', [$mid]) as $r) {
        if ($m && $r['email'] === $m['email']) {
            continue;
        }
        $out[] = ['email' => $r['email'], 'name' => (string)($r['name'] ?? ''), 'userId' => $r['user_id'] === null ? null : (int)$r['user_id'], 'isOwner' => false, 'pending' => $r['user_id'] === null];
    }
    return $out;
}

function h_meets_list(): never
{
    $u = require_user();
    $rows = q_all('SELECT m.*, o.name AS owner_name FROM {p}meets m JOIN {p}users o ON o.id = m.owner_id
        WHERE m.deleted_at IS NULL AND (m.owner_id = ? OR EXISTS (SELECT 1 FROM {p}meet_access a WHERE a.meet_id = m.id AND a.user_id = ?))
        ORDER BY m.updated_at DESC', [$u['id'], $u['id']]);
    send_json(['meets' => array_map(fn($r) => meet_meta_out($r, $u, (string)$r['owner_name']), $rows)]);
}

/** PUT meets/{mid} */
function h_meet_put(string $mid): never
{
    $u = require_user();
    path_id($mid, 'stævne-id');
    $b = read_body();
    $meta = $b->meta ?? null;
    if (!is_object($meta)) {
        fail(400, 'bad_request', 'meta mangler.');
    }
    foreach (['sessions', 'deleted', 'ownerId', 'ownerName', 'isOwner', 'archived', '_purge'] as $k) {
        unset($meta->$k);
    }
    $meta->id = $mid;
    $ts = isset($meta->updatedAt) && is_numeric($meta->updatedAt) ? (int)$meta->updatedAt : now_ms();
    $meta->updatedAt = $ts;
    if (!isset($meta->sessionOrder) || !is_array($meta->sessionOrder)) {
        $meta->sessionOrder = [];
    }
    $json = ss_json($meta);
    if (strlen($json) > LIM_META) {
        fail(413, 'too_large', 'Stævnets metadata er for store.');
    }

    $res = tx(function () use ($u, $mid, $meta, $json, $ts) {
        $m = q_row('SELECT m.*, (m.owner_id = ? OR EXISTS (SELECT 1 FROM {p}meet_access a WHERE a.meet_id = m.id AND a.user_id = ?)) AS has_access
                    FROM {p}meets m WHERE m.id = ? FOR UPDATE', [$u['id'], $u['id'], $mid]);
        if (!$m) {
            q('INSERT INTO {p}meets (id, owner_id, meta, updated_at, created_at) VALUES (?, ?, ?, ?, ?)', [$mid, $u['id'], $json, $ts, now_dt()]);
            audit((int)$u['id'], $mid, 'create_meet', (string)($meta->name ?? ''));
            return [q_row('SELECT * FROM {p}meets WHERE id = ?', [$mid]), false];
        }
        if ($m['deleted_at'] !== null) {
            fail(409, 'conflict', 'Stævnet er slettet.');
        }
        if (!(int)$m['has_access']) {
            fail(403, 'forbidden', 'Du har ikke adgang til dette stævne.');
        }
        if ($ts < (int)$m['updated_at']) {
            return [$m, true];
        }
        q('UPDATE {p}meets SET meta = ?, updated_at = ? WHERE id = ?', [$json, $ts, $mid]);
        return [q_row('SELECT * FROM {p}meets WHERE id = ?', [$mid]), false];
    });
    [$row, $stale] = $res;
    $out = ['meet' => meet_meta_out($row, $u)];
    if ($stale) {
        $out['stale'] = true;
    }
    send_json($out);
}

/**
 * GET meets/{mid}/full. $withRecords=false (Stævneplan) udelader registreringer (DSQ m.m.), seq og offentligt link.
 */
function h_meet_full(string $mid, bool $withRecords = true): never
{
    $u = require_user();
    $m = meet_for($mid, $u);
    $metaObj = meet_meta_out($m, $u);
    $docs = [];
    foreach (q_all('SELECT id, data FROM {p}sessions WHERE meet_id = ?', [$mid]) as $r) {
        $d = json_decode((string)$r['data'], false);
        if (is_object($d)) {
            $docs[(string)$r['id']] = $d;
        }
    }
    $sessions = [];
    $order = is_array($metaObj->sessionOrder ?? null) ? $metaObj->sessionOrder : [];
    foreach ($order as $sid) {
        $sid = (string)$sid;
        if (isset($docs[$sid])) {
            $sessions[] = $docs[$sid];
            unset($docs[$sid]);
        }
    }
    foreach ($docs as $d) {
        $sessions[] = $d;
    }
    $records = [];
    $seq = 0;
    foreach ($withRecords ? q_all('SELECT data, server_seq FROM {p}records WHERE meet_id = ? ORDER BY server_seq', [$mid]) : [] as $r) {
        $d = json_decode((string)$r['data'], false);
        if (is_object($d)) {
            $records[] = $d;
        }
        $seq = max($seq, (int)$r['server_seq']);
    }
    if (!$withRecords) {
        send_json(['meta' => $metaObj, 'sessions' => $sessions, 'access' => access_list($mid)]);
    }
    send_json([
        'meta' => $metaObj,
        'sessions' => $sessions,
        'records' => $records,
        'seq' => $seq,
        'access' => access_list($mid),
        'publicToken' => $m['public_token'],
    ]);
}

/** DELETE meets/{mid} */
function h_meet_delete(string $mid): never
{
    $u = require_user();
    path_id($mid, 'stævne-id');
    $row = q_row('SELECT deleted_at FROM {p}meets WHERE id = ?', [$mid]);
    if ($row && $row['deleted_at'] !== null) {
        send_json(['ok' => true]); // allerede slettet
    }
    $m = meet_for($mid, $u);
    if ((int)$m['owner_id'] !== (int)$u['id']) {
        fail(403, 'owner_only', 'Kun ejeren kan slette stævnet.');
    }
    tx(function () use ($u, $m, $mid) {
        $meta = json_decode((string)$m['meta'], true) ?: [];
        $ns = (int)q_val('SELECT COUNT(*) FROM {p}sessions WHERE meet_id = ?', [$mid]);
        $nr = (int)q_val('SELECT COUNT(*) FROM {p}records WHERE meet_id = ?', [$mid]);
        q('DELETE FROM {p}sessions WHERE meet_id = ?', [$mid]);
        q('DELETE FROM {p}records WHERE meet_id = ?', [$mid]);
        q('DELETE FROM {p}user_docs WHERE meet_id = ?', [$mid]);
        q('DELETE FROM {p}meet_access WHERE meet_id = ?', [$mid]);
        q('UPDATE {p}meets SET deleted_at = ?, deleted_by = ?, meta = ?, public_token = NULL WHERE id = ?', [now_dt(), $u['id'], '{"deleted":true}', $mid]);
        audit((int)$u['id'], $mid, 'delete_meet', ss_json(['name' => $meta['name'] ?? '', 'sessions' => $ns, 'records' => $nr]));
    });
    send_json(['ok' => true]);
}

/** PUT meets/{mid}/sessions/{sid} */
function h_session_put(string $mid, string $sid): never
{
    $u = require_user();
    meet_for($mid, $u);
    path_id($sid, 'afsnit-id');
    $b = read_body();
    $d = $b->data ?? null;
    if (!is_object($d)) {
        fail(400, 'bad_request', 'data mangler.');
    }
    $d->id = $sid;
    $ts = isset($d->updatedAt) && is_numeric($d->updatedAt) ? (int)$d->updatedAt : now_ms();
    $d->updatedAt = $ts;
    $json = ss_json($d);
    if (strlen($json) > LIM_SESSION) {
        fail(413, 'too_large', 'Afsnittet er for stort (maks. 1 MB).');
    }
    q('INSERT INTO {p}sessions (meet_id, id, data, updated_at) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE data = IF(VALUES(updated_at) >= updated_at, VALUES(data), data), updated_at = GREATEST(updated_at, VALUES(updated_at))',
        [$mid, $sid, $json, $ts]);
    send_json(['ok' => true]);
}

function h_session_delete(string $mid, string $sid): never
{
    $u = require_user();
    meet_for($mid, $u);
    path_id($sid, 'afsnit-id');
    q('DELETE FROM {p}sessions WHERE meet_id = ? AND id = ?', [$mid, $sid]);
    send_json(['ok' => true]);
}

/** PUT meets/{mid}/records/{rid} */
function h_record_put(string $mid, string $rid): never
{
    $u = require_user();
    meet_for($mid, $u);
    path_id($rid, 'registrerings-id');
    $b = read_body();
    $d = $b->data ?? null;
    if (!is_object($d)) {
        fail(400, 'bad_request', 'data mangler.');
    }
    $d->id = $rid;
    $ts = isset($d->updatedAt) && is_numeric($d->updatedAt) ? (int)$d->updatedAt : now_ms();
    $d->updatedAt = $ts;
    $json = ss_json($d);
    if (strlen($json) > LIM_RECORD) {
        fail(413, 'too_large', 'Registreringen er for stor (maks. 16 KB).');
    }
    $seq = tx(function () use ($mid, $rid, $json, $ts, $d) {
        // Seq-rækken låses først og holdes til commit, så seq-rækkefølge = commit-rækkefølge.
        $n = next_seq();
        // Backuptid, >0,3 s og spot-on udelukker hinanden pr. bane og heat. Tjekkes under seq-låsen,
        // så to enheder ikke begge kan nå at gemme hver sin.
        $other = el_taken_by($mid, $rid, $d);
        if ($other !== null) {
            fail(409, 'el_taken', 'Banen har allerede en el-tidsregistrering (' . $other . ').', ['type' => $other]);
        }
        q('INSERT INTO {p}records (meet_id, id, data, updated_at, server_seq) VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             data = IF(VALUES(updated_at) >= updated_at, VALUES(data), data),
             server_seq = IF(VALUES(updated_at) >= updated_at, VALUES(server_seq), server_seq),
             updated_at = GREATEST(updated_at, VALUES(updated_at))',
            [$mid, $rid, $json, $ts, $n]);
        return (int)q_val('SELECT server_seq FROM {p}records WHERE meet_id = ? AND id = ?', [$mid, $rid]);
    });
    send_json(['ok' => true, 'seq' => $seq]);
}

const EL_TYPES = ['BACKUP', 'NOBACKUP', 'SPOTON', 'UNDER01', 'OVER03'];

/** Typen på en anden levende el-tidsregistrering på samme løb/heat/bane, eller null. */
function el_taken_by(string $mid, string $rid, object $d): ?string
{
    if (!in_array($d->type ?? null, EL_TYPES, true) || !empty($d->deleted)) {
        return null;
    }
    $ev = (string)($d->eventId ?? '');
    $heat = $d->heat ?? null;
    $lane = $d->lane ?? null;
    if ($ev === '' || !is_numeric($heat) || !is_numeric($lane)) {
        return null;
    }
    foreach (q_all('SELECT data FROM {p}records WHERE meet_id = ? AND id <> ?', [$mid, $rid]) as $o) {
        $x = json_decode((string)$o['data'], true);
        if (is_array($x) && empty($x['deleted']) && in_array($x['type'] ?? null, EL_TYPES, true)
            && (string)($x['eventId'] ?? '') === $ev && (int)($x['heat'] ?? -1) === (int)$heat && (int)($x['lane'] ?? -1) === (int)$lane) {
            return (string)$x['type'];
        }
    }
    return null;
}

/** GET meets/{mid}/changes?since=. $withRecords=false (Stævneplan): ingen registreringer, kun metaUpdatedAt/deleted. */
function h_changes(string $mid, bool $withRecords = true): never
{
    $u = require_user();
    path_id($mid, 'stævne-id');
    $since = max(0, (int)($_GET['since'] ?? 0));
    $m = q_row('SELECT m.deleted_at, m.updated_at, (m.owner_id = ? OR EXISTS (SELECT 1 FROM {p}meet_access a WHERE a.meet_id = m.id AND a.user_id = ?)) AS has_access
                FROM {p}meets m WHERE m.id = ?', [$u['id'], $u['id'], $mid]);
    if (!$m) {
        fail(404, 'not_found', 'Stævnet findes ikke.');
    }
    if ($m['deleted_at'] !== null) {
        // Adgangsrækker slettes sammen med stævnet, så alle indloggede får beskeden (kun id'et er kendt).
        send_json(['records' => [], 'seq' => $since, 'metaUpdatedAt' => 0, 'deleted' => true]);
    }
    if (!(int)$m['has_access']) {
        fail(403, 'forbidden', 'Du har ikke adgang til dette stævne.');
    }
    $records = [];
    $seq = $since;
    foreach ($withRecords ? q_all('SELECT data, server_seq FROM {p}records WHERE meet_id = ? AND server_seq > ? ORDER BY server_seq LIMIT 5000', [$mid, $since]) : [] as $r) {
        $d = json_decode((string)$r['data'], false);
        if (is_object($d)) {
            $records[] = $d;
        }
        $seq = max($seq, (int)$r['server_seq']);
    }
    send_json(['records' => $records, 'seq' => $seq, 'metaUpdatedAt' => (int)$m['updated_at'], 'deleted' => false]);
}

/** POST meets/{mid}/access */
function h_access_add(string $mid): never
{
    $u = require_user();
    $m = meet_for($mid, $u);
    $email = norm_email(read_body()->email ?? '');
    $owner = q_row('SELECT email FROM {p}users WHERE id = ?', [$m['owner_id']]);
    $already = ($owner && $owner['email'] === $email) || q_row('SELECT 1 AS x FROM {p}meet_access WHERE meet_id = ? AND email = ?', [$mid, $email]);
    if (!$already) {
        $target = q_row('SELECT id, lang FROM {p}users WHERE email = ?', [$email]);
        q('INSERT IGNORE INTO {p}meet_access (meet_id, email, user_id, invited_by, created_at) VALUES (?, ?, ?, ?, ?)',
            [$mid, $email, $target ? $target['id'] : null, $u['id'], now_dt()]);
        audit((int)$u['id'], $mid, 'invite', $email);
        $meta = json_decode((string)$m['meta'], true) ?: [];
        $who = trim((string)$u['name']) !== '' ? (string)$u['name'] : (string)$u['email'];
        mail_invitation($email, $who, (string)($meta['name'] ?? ''), (bool)$target, $target && is_string($target['lang'] ?? null) ? $target['lang'] : null);
    }
    send_json(['access' => access_list($mid)]);
}

/** DELETE meets/{mid}/access?email= */
function h_access_remove(string $mid): never
{
    $u = require_user();
    $m = meet_for($mid, $u);
    $email = norm_email($_GET['email'] ?? '');
    $owner = q_row('SELECT email FROM {p}users WHERE id = ?', [$m['owner_id']]);
    if ($owner && $owner['email'] === $email) {
        fail(400, 'bad_request', 'Ejeren kan ikke fjernes fra stævnet.');
    }
    $n = q('DELETE FROM {p}meet_access WHERE meet_id = ? AND email = ?', [$mid, $email])->rowCount();
    if ($n > 0) {
        audit((int)$u['id'], $mid, 'remove_access', $email);
    }
    $still = q_row('SELECT 1 AS x FROM {p}meets m WHERE m.id = ? AND (m.owner_id = ? OR EXISTS (SELECT 1 FROM {p}meet_access a WHERE a.meet_id = m.id AND a.user_id = ?))', [$mid, $u['id'], $u['id']]);
    send_json(['access' => $still ? access_list($mid) : []]);
}

/**
 * PUT meets/{mid}/archive {archived: bool}. Alle med adgang. Arkivering slår det offentlige link fra;
 * det slås ikke til igen, når stævnet tages ud af arkivet.
 */
function h_meet_archive(string $mid): never
{
    $u = require_user();
    meet_for($mid, $u);
    $b = read_body();
    if (!isset($b->archived) || !is_bool($b->archived)) {
        fail(400, 'bad_request', 'archived (true/false) mangler.');
    }
    $on = $b->archived;
    tx(function () use ($u, $mid, $on) {
        $cur = q_row('SELECT archived_at FROM {p}meets WHERE id = ? FOR UPDATE', [$mid]);
        if ($on && $cur['archived_at'] === null) {
            q('UPDATE {p}meets SET archived_at = ?, public_token = NULL WHERE id = ?', [now_dt(), $mid]);
            audit((int)$u['id'], $mid, 'archive', '');
        } elseif (!$on && $cur['archived_at'] !== null) {
            q('UPDATE {p}meets SET archived_at = NULL WHERE id = ?', [$mid]);
            audit((int)$u['id'], $mid, 'unarchive', '');
        }
    });
    $m = q_row('SELECT * FROM {p}meets WHERE id = ?', [$mid]);
    send_json(['meet' => meet_meta_out($m, $u), 'publicToken' => $m['public_token']]);
}

/** POST meets/{mid}/share */
function h_share_on(string $mid): never
{
    $u = require_user();
    $m = meet_for($mid, $u);
    if ($m['archived_at'] !== null) {
        fail(409, 'archived', 'Stævnet er arkiveret. Tag det ud af arkivet for at dele statistikken.');
    }
    $token = bin2hex(random_bytes(16));
    q('UPDATE {p}meets SET public_token = ? WHERE id = ?', [$token, $mid]);
    audit((int)$u['id'], $mid, 'share_on', '');
    send_json(['publicToken' => $token]);
}

function h_share_off(string $mid): never
{
    $u = require_user();
    meet_for($mid, $u);
    q('UPDATE {p}meets SET public_token = NULL WHERE id = ?', [$mid]);
    audit((int)$u['id'], $mid, 'share_off', '');
    send_json(['ok' => true]);
}
