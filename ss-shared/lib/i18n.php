<?php
declare(strict_types=1);

/**
 * Serverbeskeder på dansk (standard) og engelsk.
 * Danske tekster er nøglen; tr() svarer med originalen, hvis sproget er dansk eller teksten er ukendt.
 */

/** Gyldige sprogkoder for users.lang. */
const SS_LANGS = ['da', 'en'];

/** Er $v en gyldig værdi for lang (null, 'da' eller 'en')? Streng sammenligning, ingen typekonvertering. */
function lang_valid(mixed $v): bool
{
    return $v === null || (is_string($v) && in_array($v, SS_LANGS, true));
}

/** Sproget for den aktuelle forespørgsel: 'en' kun hvis headeren X-SS-Lang er præcis 'en', ellers 'da'. */
function req_lang(): string
{
    return (($_SERVER['HTTP_X_SS_LANG'] ?? '') === 'en') ? 'en' : 'da';
}

/** Eksakte oversættelser (dansk => engelsk). */
function i18n_table(): array
{
    static $t = null;
    if ($t !== null) {
        return $t;
    }
    return $t = [
        // Login og bruger
        'For mange forsøg. Prøv igen om lidt.' => 'Too many attempts. Please try again shortly.',
        'Koden skal være 6 cifre.' => 'The code must be 6 digits.',
        'Koden er ugyldig eller udløbet. Bed om en ny kode.' => 'The code is invalid or has expired. Please request a new code.',
        'For mange forkerte forsøg. Bed om en ny kode.' => 'Too many wrong attempts. Please request a new code.',
        'Forkert kode.' => 'Wrong code.',
        'Koden er allerede brugt.' => 'The code has already been used.',
        'Du skal logge ind.' => 'You must log in.',
        'Kun administratorer har adgang.' => 'Administrators only.',
        'Navn og klub skal udfyldes.' => 'Name and club are required.',
        'app_role skal være parent eller coach.' => 'app_role must be parent or coach.',
        'lang skal være da, en eller null.' => 'lang must be da, en or null.',
        'Ugyldig e-mailadresse.' => 'Invalid email address.',
        // Generelle/forespørgsel
        'Forespørgslen er for stor.' => 'The request is too large.',
        'Ugyldig JSON i forespørgslen.' => 'Invalid JSON in the request.',
        'Manglende X-SS-header.' => 'Missing X-SS header.',
        'Metoden er ikke tilladt.' => 'Method not allowed.',
        'Ukendt API-sti.' => 'Unknown API path.',
        'Der opstod en serverfejl.' => 'A server error occurred.',
        'Ugyldigt id.' => 'Invalid ID.',
        'Ugyldigt stævne-id.' => 'Invalid meet ID.',
        'Ugyldigt afsnit-id.' => 'Invalid session ID.',
        'Ugyldigt registrerings-id.' => 'Invalid record ID.',
        // Konfiguration og mail
        'ss-shared/config.php mangler. Kopiér ss-shared/config.sample.php til ss-shared/config.php og udfyld den.' => 'ss-shared/config.php is missing. Copy ss-shared/config.sample.php to ss-shared/config.php and fill it in.',
        'config.php skal returnere et array.' => 'config.php must return an array.',
        'Appens config.php skal returnere et array.' => 'The app\'s config.php must return an array.',
        'Ugyldigt tabelpræfiks i config.php.' => 'Invalid table prefix in config.php.',
        'Mailen kunne ikke sendes.' => 'The email could not be sent.',
        'Ukendt mail.mode i config.php.' => 'Unknown mail.mode in config.php.',
        // Admin
        'Ugyldigt bruger-id.' => 'Invalid user ID.',
        'isAdmin (true/false) mangler.' => 'isAdmin (true/false) is missing.',
        'Brugeren findes ikke.' => 'The user does not exist.',
        'Den sidste administrator kan ikke fjernes.' => 'The last administrator cannot be removed.',
        // Stævner og adgang
        'Stævnet findes ikke.' => 'The meet does not exist.',
        'Du har ikke adgang til dette stævne.' => 'You do not have access to this meet.',
        'meta mangler.' => 'meta is missing.',
        'data mangler.' => 'data is missing.',
        'Stævnets metadata er for store.' => 'The meet metadata is too large.',
        'Stævnet er slettet.' => 'The meet has been deleted.',
        'Kun ejeren kan slette stævnet.' => 'Only the owner can delete the meet.',
        'Afsnittet er for stort (maks. 1 MB).' => 'The session is too large (max 1 MB).',
        'Registreringen er for stor (maks. 16 KB).' => 'The record is too large (max 16 KB).',
        'Ejeren kan ikke fjernes fra stævnet.' => 'The owner cannot be removed from the meet.',
        'archived (true/false) mangler.' => 'archived (true/false) is missing.',
        'Stævnet er arkiveret. Tag det ud af arkivet for at dele statistikken.' => 'The meet is archived. Unarchive it to share the statistics.',
        'Linket findes ikke eller er slået fra.' => 'The link does not exist or has been turned off.',
        // Import fra svømmetider.dk
        'Svømmetider.dk svarede med en ugyldig videresendelse.' => 'Svømmetider.dk responded with an invalid redirect.',
        'Filen fra svømmetider.dk er for stor.' => 'The file from svømmetider.dk is too large.',
        'Kunne ikke få forbindelse til svømmetider.dk. Prøv igen om lidt.' => 'Could not connect to svømmetider.dk. Please try again shortly.',
        'For mange videresendelser fra svømmetider.dk.' => 'Too many redirects from svømmetider.dk.',
        'Stævnet blev ikke fundet på svømmetider.dk' => 'The meet was not found on svømmetider.dk',
        'Linket skal være til et stævne på svømmetider.dk' => 'The link must point to a meet on svømmetider.dk',
        'Ugyldigt fil-link.' => 'Invalid file link.',
        'Filen blev ikke fundet på svømmetider.dk.' => 'The file was not found on svømmetider.dk.',
        'Filen er ikke en PDF.' => 'The file is not a PDF.',
        // Stævneplan: egne dokumenter
        'Ugyldigt dokument-id.' => 'Invalid document ID.',
        'Dokumentet er for stort.' => 'The document is too large.',
        'For mange dokumenter i stævnet.' => 'Too many documents in the meet.',
        'fields skal være et objekt.' => 'fields must be an object.',
        'For mange felter.' => 'Too many fields.',
        'Ugyldigt feltnavn.' => 'Invalid field name.',
        'deleted kræver en boolsk værdi og t (ms).' => 'deleted requires a boolean value and t (ms).',
        'fields eller deleted mangler.' => 'fields or deleted is missing.',
    ];
}

/** Mønstre for beskeder med indlejrede værdier: [regex, engelsk skabelon med $1, $2 …]. */
function i18n_patterns(): array
{
    static $p = null;
    if ($p !== null) {
        return $p;
    }
    return $p = [
        ['/^Banen har allerede en el-tidsregistrering \((.*)\)\.$/su', 'The lane already has an electronic timing record ($1).'],
        ['/^Svømmetider\.dk svarede med fejl \((.*)\)\. Prøv igen om lidt\.$/su', 'Svømmetider.dk responded with an error ($1). Please try again shortly.'],
        ['/^Svømmetider\.dk svarede med fejl \((.*)\)\.$/su', 'Svømmetider.dk responded with an error ($1).'],
        ['/^Ukendt dokumenttype \(tilladt: (.*)\)\.$/su', 'Unknown document type (allowed: $1).'],
        ['/^Feltet "(.*)" mangler et gyldigt t \(ms\)\.$/su', 'The field "$1" is missing a valid t (ms).'],
        ['/^Mailen kunne ikke sendes\. \((.*)\)$/su', 'The email could not be sent. ($1)'],
    ];
}

/** Oversæt en dansk servertekst til sproget for den aktuelle forespørgsel. Ukendt tekst returneres uændret. */
function tr(string $da, ?string $lang = null): string
{
    if (($lang ?? req_lang()) !== 'en') {
        return $da;
    }
    $t = i18n_table();
    if (isset($t[$da])) {
        return $t[$da];
    }
    foreach (i18n_patterns() as [$re, $tpl]) {
        if (preg_match($re, $da, $m)) {
            // Erstat $1, $2 … manuelt, så indlejrede værdier med $ eller \ ikke tolkes
            return preg_replace_callback('/\$(\d)/', fn($x) => $m[(int)$x[1]] ?? '', $tpl) ?? $da;
        }
    }
    return $da;
}
