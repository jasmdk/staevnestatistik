<?php
declare(strict_types=1);

/** Genererer staevnestatistik/og-image.png (1200x630) til link-forhåndsvisning: php tools/make_og_image.php */

$W = 1200;
$H = 630;
$font = 'C:/Windows/Fonts/segoeuib.ttf';
$fontLight = 'C:/Windows/Fonts/segoeui.ttf';
$im = imagecreatetruecolor($W, $H);
imageantialias($im, true);
$bg = imagecolorallocate($im, 0x0a, 0x5a, 0x91);
$line = imagecolorallocate($im, 0x3b, 0x86, 0xb8);
$dot = imagecolorallocate($im, 0x8f, 0xc3, 0xe6);
$white = imagecolorallocate($im, 255, 255, 255);
$soft = imagecolorallocate($im, 0xd6, 0xea, 0xf8);
imagefilledrectangle($im, 0, 0, $W, $H, $bg);

// Banelinjer med bøjer (prikker) i bunden
$ys = [470, 508, 546, 584];
foreach ($ys as $k => $y) {
    imagesetthickness($im, 3);
    imageline($im, 0, $y, $W, $y, $line);
    for ($x = ($k % 2) * 14; $x < $W; $x += 28) {
        imagefilledellipse($im, $x, $y, 9, 9, $dot);
    }
}
imagesetthickness($im, 1);

imagettftext($im, 96, 0, 80, 270, $white, $font, 'Stævnestatistik');
imagettftext($im, 38, 0, 84, 360, $soft, $fontLight, 'Starter · DSQ · el-tid · afstemning');

imagepng($im, __DIR__ . '/../staevnestatistik/og-image.png', 9);
echo "OK\n";
