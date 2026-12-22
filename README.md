# Montaż

Przeglądarka projektu kuchni / mebli dla montażystów. Pokazuje projekt w 3D z teksturami dekorów, montaż szafka po szafce
z kartą montażową i rysunki całości z wymiarami. Nie ma w niej cen ani edycji. Działa na komputerze i na telefonie, bez internetu.

## Jak użyć
1. W **Projektancie Kuchni 3D** otwórz projekt i wybierz **Karty montażowe szafek**, a potem **Paczka dla montażysty**.
   Powstaje plik `<Projekt> - montaż.json`. Wyślij go montażyście (WhatsApp, e-mail).
2. Montażysta otwiera paczkę:
   - **telefon (aplikacja):** raz otwiera stronę Montażu z GitHub Pages i instaluje ją (Android: „Zainstaluj aplikację” albo menu
     Chrome → „Dodaj do ekranu głównego”; iPhone: Safari → Udostępnij → „Do ekranu początkowego”). Potem na Androidzie paczkę
     z WhatsAppa wystarczy **Udostępnij → Montaż**; wszędzie działa też **Otwórz paczkę**. Aplikacja działa bez internetu.
   - **komputer:** ta sama strona albo plik `dist/montaz.html` (dwuklik) i **Otwórz paczkę** / przeciągnięcie pliku do okna.
   Otwarte paczki zostają w **Ostatnio otwierane** (w pamięci tego telefonu / komputera, do 8 projektów). Paczka nigdy nie trafia
   na serwer — strona tylko ją wyświetla.

### Projekty same na telefon montażysty (serwer)
- Serwer: folder `serwer/` (PHP 8 + SQLite, bez MySQL) wgrany jako `montaz-api/`. Teraz na TrueNAS:
  panel **http://192.168.1.200:8090/montaz-api/** (pierwsze wejście ustawia hasło panelu), aplikacja do testów w sieci domowej
  **http://192.168.1.200:8090/montaz/** (kopia `docs/`).
- W panelu: **Dodaj** montażystę → **Kopiuj** / **WhatsApp** wysyła mu link. Montażysta otwiera link raz na telefonie (albo w aplikacji
  „Masz link od projektanta? Połącz ten telefon” i wkleja go) — od tej pory widzi **Moje projekty**.
- Projektant: Karty montażowe szafek → **Wyślij montażyście** → za pierwszym razem ⚙ adres serwera i klucz wysyłania (z panelu,
  sekcja Ustawienia) → wybór montażysty → **Wyślij**. Ponowne wysłanie tego samego projektu zastępuje starą paczkę.
- Panel pokazuje, kto co pobrał; **Wyłącz** / **Nowy link** odcina telefon (np. zgubiony). Paczki starsze niż 90 dni usuwają się same.
- Klucze idą tylko w nagłówkach, `dane/` jest zamknięte (.htaccess). Strona z https (GitHub Pages) nie połączy się z serwerem
  po http — dlatego do testów aplikacja leży też na TrueNAS; po przeniesieniu na Hostinger (https) zadziała z każdego adresu.
- Przeniesienie na Hostinger: wgraj `serwer/` jako `montaz-api/` (i `docs/` jako `montaz/`), wejdź w panel, ustaw hasło,
  dodaj montażystów od nowa (nowe linki), w Projektancie ⚙ zmień adres i klucz. TrueNAS zostaje bez zmian.

### Kod QR na karcie montażowej
- Każda karta w Projektancie ma w nagłówku kod QR: `<adres Montażu>#szafka=<nr>&pj=<nazwa projektu>`. Adres jak link montażysty
  (serwer z „Wyślij montażyście”: `…/montaz-api/` → `…/montaz/`), bez serwera GitHub Pages. Montaż otwiera projekt o tej nazwie
  (otwarty, „Ostatnio otwierane”, potem „Moje projekty”) na tej szafce. W kartach w paczce kodu nie ma.
- Android 12+: żeby skan otwierał zainstalowaną aplikację, a nie przeglądarkę — Ustawienia → Aplikacje → Montaż → Otwieraj domyślnie →
  „Otwieraj obsługiwane linki” i zaznaczyć `hitkris.github.io` (raz na telefonie).

Zakładki:
- **Montaż**: lista szafek w kolejności montażu (stojące ściana po ścianie od lewego narożnika, potem wiszące, na końcu pozostałe).
  Strzałki ◀ ▶ albo ← → na klawiaturze. W 3D szafki już zamontowane są w kolorach dekorów, bieżąca na pomarańczowo, następne
  jako cień. Zamontowane szafki, które z miejsca kamery zasłaniają bieżącą, robią się przezroczyste. **Fronty** chowa fronty
  wszystkich szafek, **Elementy** pokazuje listę frontów, formatek i okuć bieżącej szafki — odznaczenie chowa element w 3D.
  Obok jest karta montażowa: rzuty, formatki, nawiercenia, okucia i kolejność składania.
- **3D całości** (też z przyciskiem Fronty): obracanie (lewy przycisk / jeden palec), przybliżanie (kółko / dwa palce), przesuwanie (prawy przycisk).
- **Rysunki**: rzut z góry i widoki ścian. Klik „powiększ” otwiera arkusz w pełnym rozmiarze.

## Budowa
- `src/montaz.html`: cała strona (HTML, CSS, JS). `vendor/`: three.js r128 i OrbitControls (kopia z `node_modules` Projektanta).
- `pwa/`: manifest, `sw.js` (praca bez internetu, „Udostępnij → Montaż”), ikony (`node tools/ikony.mjs`).
- `node build.mjs` składa `dist/montaz.html` (jeden plik do wysłania) i `docs/` (aplikacja dla GitHub Pages: gałąź `main`,
  folder `/docs`). Po zmianie: build, commit, push — zainstalowane aplikacje pobiorą nową wersję przy następnym otwarciu z internetem.
- Paczkę liczy Projektant (`src/js/30-paczka-montaz.js`, format `montaz-paczka` v2): bryły 3D (trójkąty w mm, współrzędne
  tekstur z dopasowaniem słojów), zdjęcia użytych dekorów (webp, 512 px), karty (`cdCard`), rysunki (`drSheets`/`drSvg`)
  i kolejność (`mzOrder`). Montaż niczego nie liczy. Zdjęcia dekorów są w paczce tylko, gdy Projektant działa z serwera
  (`Uruchom projektant.bat`); otwarty z pliku daje tekstury rysowane.

## Testy
- `node tests/serwer.test.mjs <adres montaz-api/>` — cała droga: panel, Projektant „Wyślij montażyście”, Montaż „Moje projekty”,
  wyłączenie montażysty. Potrzebuje ŚWIEŻEJ kopii serwera (np. `montaz-api-test/`; ustawia losowe hasło panelu) — po teście ją usuń.
- `node tools/paczka-z-projektu.mjs <projekt.json>` robi paczkę z pliku projektu (Playwright z Projektanta, Chrome bez okna)
  i zapisuje ją do `paczki/` (poza repo — dane klientów).
- `node build.mjs && node tests/montaz.test.mjs [projekt.json]` robi paczkę z prawdziwego projektu, sprawdza tekstury, brak cen,
  przechodzi przez wszystkie szafki, 3D, rysunki, tryb telefonu (375 px), listę ostatnich projektów i aplikację z `docs/`
  (manifest, praca bez internetu, „Udostępnij”). Zrzuty zapisuje do `tests/out/`. Nie uruchamiać równolegle ze smoke Projektanta.
