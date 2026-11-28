<?php
// Panel paczek montażu: montażyści (link do sparowania telefonu), wysłane paczki, klucz wysyłania dla Projektanta.
// Pierwsze wejście ustawia hasło panelu.
declare(strict_types=1);
require __DIR__ . '/wspolne.php';
session_name('montazpanel');
session_start();
header('Cache-Control: no-store');
date_default_timezone_set('Europe/Warsaw');

$u = ustawienia();
$sk = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$baza = $sk . '://' . $_SERVER['HTTP_HOST'] . rtrim(dirname($_SERVER['SCRIPT_NAME']), '/\\');
$apiUrl = $baza . '/api.php';
$msg = '';
if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = nowyToken();
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($post && !hash_equals($_SESSION['csrf'], (string)($_POST['csrf'] ?? ''))) { http_response_code(400); exit('Formularz wygasł — odśwież stronę.'); }
function wroc(string $m = ''): void { header('Location: admin.php' . ($m !== '' ? '?m=' . urlencode($m) : '')); exit; }

if (!$u) {
  if ($post && ($_POST['a'] ?? '') === 'start') {
    $p = (string)($_POST['haslo'] ?? '');
    if (mb_strlen($p) < 8) $msg = 'Hasło musi mieć co najmniej 8 znaków.';
    elseif ($p !== (string)($_POST['haslo2'] ?? '')) $msg = 'Hasła się różnią.';
    else {
      db();
      zapiszUstawienia(['haslo' => password_hash($p, PASSWORD_DEFAULT), 'klucz' => nowyToken(),
        'app' => $sk . '://' . $_SERVER['HTTP_HOST'] . rtrim(dirname(dirname($_SERVER['SCRIPT_NAME'])), '/\\') . '/montaz/']);
      session_regenerate_id(true);
      $_SESSION['ok'] = 1;
      wroc('Panel gotowy. Dodaj pierwszego montażystę.');
    }
  }
} elseif (empty($_SESSION['ok'])) {
  if ($post && ($_POST['a'] ?? '') === 'login') {
    if (password_verify((string)($_POST['haslo'] ?? ''), (string)$u['haslo'])) { session_regenerate_id(true); $_SESSION['ok'] = 1; wroc(); }
    sleep(1);
    $msg = 'Złe hasło.';
  }
} elseif ($post) {
  $a = (string)($_POST['a'] ?? '');
  $id = (int)($_POST['id'] ?? 0);
  if ($a === 'wyloguj') { session_destroy(); wroc(); }
  if ($a === 'dodaj') {
    $imie = mb_substr(trim((string)($_POST['imie'] ?? '')), 0, 80);
    if ($imie === '') wroc('Podaj imię montażysty.');
    db()->prepare('INSERT INTO montazysci(imie, token, utworzono) VALUES(?,?,?)')->execute([$imie, nowyToken(), teraz()]);
    wroc('Dodano: ' . $imie . '. Wyślij mu link do sparowania telefonu.');
  }
  if ($a === 'link') { db()->prepare('UPDATE montazysci SET token=? WHERE id=?')->execute([nowyToken(), $id]); wroc('Nowy link gotowy — stary przestał działać.'); }
  if ($a === 'aktywny') { db()->prepare('UPDATE montazysci SET aktywny=1-aktywny WHERE id=?')->execute([$id]); wroc(); }
  if ($a === 'usun_m') {
    $q = db()->prepare('SELECT * FROM paczki WHERE montazysta=?'); $q->execute([$id]);
    foreach ($q->fetchAll() as $p) usunPaczke($p);
    db()->prepare('DELETE FROM montazysci WHERE id=?')->execute([$id]);
    wroc('Usunięto montażystę i jego paczki.');
  }
  if ($a === 'usun_p') {
    $q = db()->prepare('SELECT * FROM paczki WHERE id=?'); $q->execute([$id]);
    if ($p = $q->fetch()) usunPaczke($p);
    wroc('Usunięto paczkę.');
  }
  if ($a === 'app') {
    $app = trim((string)($_POST['app'] ?? ''));
    if (!preg_match('~^https?://~', $app)) wroc('Adres aplikacji musi zaczynać się od http:// albo https://');
    $u['app'] = $app; zapiszUstawienia($u); wroc('Zapisano adres aplikacji.');
  }
  if ($a === 'klucz') { $u['klucz'] = nowyToken(); zapiszUstawienia($u); wroc('Nowy klucz wysyłania — wpisz go w Projektancie.'); }
  wroc();
}
if (!$msg) $msg = (string)($_GET['m'] ?? '');
$zal = $u && !empty($_SESSION['ok']);
if ($zal) sprzatnij();
function czas(?string $t): string { return $t ? date('d.m.Y H:i', strtotime($t)) : '—'; }
function form(string $a, string $txt, int $id = 0, string $conf = '', string $kl = ''): string {
  return '<form method="post" class="in"' . ($conf ? ' onsubmit="return confirm(' . h(json_encode($conf, JSON_UNESCAPED_UNICODE)) . ')"' : '') . '>'
    . '<input type="hidden" name="csrf" value="' . h($_SESSION['csrf']) . '"><input type="hidden" name="a" value="' . h($a) . '">'
    . ($id ? '<input type="hidden" name="id" value="' . $id . '">' : '') . '<button class="' . h($kl) . '">' . h($txt) . '</button></form>';
}
?><!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Montaż — panel</title>
<style>
:root{--bg:#f3f1ec;--panel:#fff;--ink:#1f1d1a;--mute:#6d675e;--line:#ddd7cc;--acc:#c8661e;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#181716;--panel:#242220;--ink:#ece8e1;--mute:#a59e93;--line:#3a3733;--acc:#e07a2e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,"Segoe UI",Arial,sans-serif}
.w{max-width:1000px;margin:0 auto;padding:16px}
h1{font-size:22px;margin:4px 0 14px;display:flex;justify-content:space-between;align-items:center;gap:8px}
section{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:0 0 14px}
h2{font-size:15px;margin:0 0 10px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:7px 6px;border-top:1px solid var(--line);vertical-align:middle}
th{font-size:12px;color:var(--mute);font-weight:600;border:0}
input[type=text],input[type=password],input[type=url]{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:inherit;width:100%}
button{font:inherit;color:inherit;border:1px solid var(--line);background:var(--bg);border-radius:8px;padding:6px 10px;cursor:pointer;white-space:nowrap}
button.acc{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:600}button.del{color:#c0392b}
form.in{display:inline}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.row>input{flex:1;min-width:180px}
.msg{background:#3f7d4a22;border:1px solid #3f7d4a66;border-radius:10px;padding:9px 12px;margin-bottom:14px}
.mute{color:var(--mute);font-size:13px}.off{opacity:.5}.nowa{color:var(--acc);font-weight:600}
code{font-size:12px;word-break:break-all}
@media (max-width:700px){td,th{display:block;border:0;padding:3px 0}tr{display:block;border-top:1px solid var(--line);padding:8px 0}th{display:none}}
</style></head><body><div class="w">
<?php if (!$u): ?>
  <h1>Montaż — pierwsze uruchomienie</h1>
  <?php if ($msg): ?><div class="msg"><?= h($msg) ?></div><?php endif; ?>
  <section><h2>Ustaw hasło panelu</h2>
  <form method="post"><input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>"><input type="hidden" name="a" value="start">
    <p><input type="password" name="haslo" placeholder="Hasło (min. 8 znaków)" autocomplete="new-password" required></p>
    <p><input type="password" name="haslo2" placeholder="Powtórz hasło" autocomplete="new-password" required></p>
    <button class="acc">Zapisz i wejdź</button></form></section>
<?php elseif (!$zal): ?>
  <h1>Montaż — panel</h1>
  <?php if ($msg): ?><div class="msg"><?= h($msg) ?></div><?php endif; ?>
  <section><form method="post" class="row"><input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>"><input type="hidden" name="a" value="login">
    <input type="password" name="haslo" placeholder="Hasło panelu" autocomplete="current-password" autofocus required><button class="acc">Wejdź</button></form></section>
<?php else:
  $ms = db()->query('SELECT m.*, (SELECT COUNT(*) FROM paczki p WHERE p.montazysta=m.id) AS ile FROM montazysci m ORDER BY m.imie')->fetchAll();
  $ps = db()->query('SELECT p.*, m.imie FROM paczki p JOIN montazysci m ON m.id=p.montazysta ORDER BY p.wyslano DESC')->fetchAll(); ?>
  <h1>Montaż — panel <?= form('wyloguj', 'Wyloguj') ?></h1>
  <?php if ($msg): ?><div class="msg"><?= h($msg) ?></div><?php endif; ?>
  <section><h2>Montażyści</h2>
    <form method="post" class="row" style="margin-bottom:10px"><input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>"><input type="hidden" name="a" value="dodaj">
      <input type="text" name="imie" placeholder="Imię / nazwa montażysty" maxlength="80" required><button class="acc">Dodaj</button></form>
    <?php if (!$ms): ?><p class="mute">Nikogo jeszcze nie ma.</p><?php else: ?>
    <table><tr><th>Montażysta</th><th>Link do sparowania telefonu</th><th>Paczki</th><th></th></tr>
    <?php foreach ($ms as $m): $link = $u['app'] . '#para=' . $m['token'] . '&api=' . rawurlencode($apiUrl); ?>
      <tr class="<?= $m['aktywny'] ? '' : 'off' ?>"><td><b><?= h($m['imie']) ?></b><?= $m['aktywny'] ? '' : '<br><span class="mute">wyłączony</span>' ?></td>
        <td><div class="row"><input type="text" readonly value="<?= h($link) ?>" onclick="this.select()">
          <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.value).then(()=>{this.textContent='Skopiowano'})">Kopiuj</button>
          <a href="https://wa.me/?text=<?= h(rawurlencode('Montaż — otwórz ten link na swoim telefonie (raz), potem projekty będą przychodzić same: ' . $link)) ?>" target="_blank" rel="noopener"><button type="button">WhatsApp</button></a></div></td>
        <td><?= (int)$m['ile'] ?></td>
        <td><div class="row"><?= form('link', 'Nowy link', (int)$m['id'], 'Stary link i sparowany telefon stracą dostęp. Kontynuować?') ?>
          <?= form('aktywny', $m['aktywny'] ? 'Wyłącz' : 'Włącz', (int)$m['id']) ?>
          <?= form('usun_m', 'Usuń', (int)$m['id'], 'Usunąć montażystę ' . $m['imie'] . ' i wszystkie jego paczki?', 'del') ?></div></td></tr>
    <?php endforeach; ?></table><?php endif; ?>
    <p class="mute">Montażysta otwiera link raz na swoim telefonie (w przeglądarce albo w zainstalowanej aplikacji Montaż) — potem projekty wysłane do niego z Projektanta pojawiają się w „Moje projekty”. „Nowy link” odcina stary telefon (np. zgubiony).</p>
  </section>
  <section><h2>Wysłane paczki</h2>
    <?php if (!$ps): ?><p class="mute">Brak. Wysyłasz je z Projektanta: Karty montażowe szafek → Wyślij montażyście.</p><?php else: ?>
    <table><tr><th>Projekt</th><th>Montażysta</th><th>Wysłano</th><th>Pobrano</th><th>Rozmiar</th><th></th></tr>
    <?php foreach ($ps as $p): ?>
      <tr><td><b><?= h($p['nazwa']) ?></b></td><td><?= h($p['imie']) ?></td><td><?= czas($p['wyslano']) ?></td>
        <td><?= $p['pobrano'] ? czas($p['pobrano']) : '<span class="nowa">jeszcze nie</span>' ?></td><td><?= number_format($p['rozmiar'] / 1048576, 1, ',', '') ?> MB</td>
        <td><?= form('usun_p', 'Usuń', (int)$p['id'], 'Usunąć paczkę ' . $p['nazwa'] . ' z serwera?', 'del') ?></td></tr>
    <?php endforeach; ?></table><?php endif; ?>
    <p class="mute">Paczki starsze niż <?= DNI_PRZECHOWANIA ?> dni usuwają się same. Paczka pobrana przez montażystę zostaje w jego telefonie.</p>
  </section>
  <section><h2>Ustawienia</h2>
    <p><b>Dla Projektanta</b> (Karty montażowe szafek → Wyślij montażyście → ⚙):</p>
    <div class="row"><span style="min-width:120px">Adres serwera</span><input type="text" readonly value="<?= h($apiUrl) ?>" onclick="this.select()"></div>
    <div class="row" style="margin-top:6px"><span style="min-width:120px">Klucz wysyłania</span><input type="text" readonly value="<?= h($u['klucz']) ?>" onclick="this.select()">
      <?= form('klucz', 'Nowy klucz', 0, 'Projektant ze starym kluczem przestanie wysyłać. Kontynuować?') ?></div>
    <form method="post" class="row" style="margin-top:14px"><input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>"><input type="hidden" name="a" value="app">
      <span style="min-width:120px">Adres aplikacji Montaż</span><input type="url" name="app" value="<?= h($u['app']) ?>" required><button>Zapisz</button></form>
    <p class="mute">Adres, pod którym montażysta otwiera Montaż — z niego powstają linki do sparowania. Strona Montażu z https (GitHub Pages) potrzebuje serwera też na https.</p>
  </section>
<?php endif; ?>
</div></body></html>
