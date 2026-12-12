<?php
declare(strict_types=1);

/** Enhedstest af ss-shared/lib/i18n.php uden database: php tests/i18n_test.php */

require __DIR__ . '/../ss-shared/lib/http.php';

$fail = 0;
function eq(string $name, mixed $got, mixed $want): void
{
    global $fail;
    if ($got === $want) {
        echo "PASS  $name\n";
    } else {
        $fail++;
        echo "FAIL  $name\n  got:  " . json_encode($got) . "\n  want: " . json_encode($want) . "\n";
    }
}

// req_lang
unset($_SERVER['HTTP_X_SS_LANG']);
eq('req_lang uden header', req_lang(), 'da');
foreach (['en' => 'en', 'da' => 'da', 'EN' => 'da', 'en-US' => 'da', ' en' => 'da', '' => 'da', 'fr' => 'da'] as $h => $want) {
    $_SERVER['HTTP_X_SS_LANG'] = $h;
    eq("req_lang '$h'", req_lang(), $want);
}

// tr, dansk (standard)
$_SERVER['HTTP_X_SS_LANG'] = 'da';
eq('tr da uændret', tr('Forkert kode.'), 'Forkert kode.');
unset($_SERVER['HTTP_X_SS_LANG']);
eq('tr uden header uændret', tr('Du skal logge ind.'), 'Du skal logge ind.');

// tr, engelsk
$_SERVER['HTTP_X_SS_LANG'] = 'en';
eq('tr en eksakt', tr('Forkert kode.'), 'Wrong code.');
eq('tr en login', tr('Du skal logge ind.'), 'You must log in.');
eq('tr en adgang', tr('Du har ikke adgang til dette stævne.'), 'You do not have access to this meet.');
eq('tr en stævne-id', tr('Ugyldigt stævne-id.'), 'Invalid meet ID.');
eq('tr en mønster el-tid', tr('Banen har allerede en el-tidsregistrering (SPOT).'), 'The lane already has an electronic timing record (SPOT).');
eq('tr en mønster svømmetider', tr('Svømmetider.dk svarede med fejl (503). Prøv igen om lidt.'), 'Svømmetider.dk responded with an error (503). Please try again shortly.');
eq('tr en mønster felt', tr('Feltet "a$1" mangler et gyldigt t (ms).'), 'The field "a$1" is missing a valid t (ms).');
eq('tr en mønster dokumenttype', tr('Ukendt dokumenttype (tilladt: a, b).'), 'Unknown document type (allowed: a, b).');
eq('tr en ukendt tekst', tr('Noget helt andet'), 'Noget helt andet');
eq('tr en allerede engelsk', tr('Wrong code.'), 'Wrong code.');
eq('tr eksplicit sprog da', tr('Forkert kode.', 'da'), 'Forkert kode.');

// fail() oversætter, ApiError-koden er uændret
try {
    fail(400, 'bad_request', 'Forkert kode.');
} catch (ApiError $e) {
    eq('fail message en', $e->getMessage(), 'Wrong code.');
    eq('fail errorCode', $e->errorCode, 'bad_request');
    eq('fail status', $e->status, 400);
}
$_SERVER['HTTP_X_SS_LANG'] = 'da';
try {
    fail(400, 'bad_request', 'Forkert kode.');
} catch (ApiError $e) {
    eq('fail message da', $e->getMessage(), 'Forkert kode.');
}

// lang-validering
eq('lang_valid da', lang_valid('da'), true);
eq('lang_valid en', lang_valid('en'), true);
eq('lang_valid null', lang_valid(null), true);
eq('lang_valid fr', lang_valid('fr'), false);
eq('lang_valid EN', lang_valid('EN'), false);
eq('lang_valid tom', lang_valid(''), false);
eq('lang_valid tal', lang_valid(1), false);
eq('lang_valid array', lang_valid(['en']), false);

// Hver engelsk tekst er forskellig fra sin danske nøgle og ikke tom
$bad = 0;
foreach (i18n_table() as $da => $en) {
    if ($en === '' || $en === $da) {
        $bad++;
    }
}
eq('tabel uden tomme/uændrede oversættelser', $bad, 0);
echo 'Oversættelser i tabellen: ' . count(i18n_table()) . ' + ' . count(i18n_patterns()) . " mønstre\n";

echo $fail === 0 ? "\nAlle OK\n" : "\n$fail FEJL\n";
exit($fail === 0 ? 0 : 1);
