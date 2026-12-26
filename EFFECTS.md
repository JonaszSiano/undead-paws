# Undead Paws - efekty (stan prac)

## Nasze efekty (gotowe, zapisane)

| Efekt | Karta / zdarzenie | Pliki | Gdzie wpięty |
|---|---|---|---|
| Tasowanie talii (riffle, 1700 ms, 1 przetasowanie, przechył 13,5, grubość 0,8, ruch liniowy; liczba kart = realna talia) | start partii, Wir, Kopacz Mogił | `fx.js`, lab: `fx.html` | `tv.html` (nakładka na cały ekran) |
| Przywołanie (scena z GIF-a z miękkimi brzegami, wycięta poświata, słup światła, spory, karta z ziemi, baner, fala, błysk, drżenie; ok. 4,3 s) | Wskrzeszenie | `fx-summon.js`, `assets/fx/scene.gif`, `assets/fx/burst.webm`, lab: `fx-zombie.html` | `tv.html` (gdy `lastPlay.kind === 'save'`) |

Ustawienia przywołania i tasowania są w kodzie jako `FX.SUMMON_DEFAULTS` i `FX.DEFAULTS`. Laboratoria zapamiętują własne wartości w przeglądarce
i mają przycisk "Pokaż ustawienia do skopiowania".

## Karty bez własnej animacji (na ekranie stołu mają na razie tylko wspólne pojawienie się karty)

| Karta (id) | Co robi | Pomysł na animację |
|---|---|---|
| Lont (`explode`) | wybuch po dobraniu | odkrycie karty, zapalony lont, eksplozja, wyeliminowanie gracza |
| Natarcie x2 (`attack`) | następny gracz bierze 2 tury | karta leci do następnego gracza, licznik tur |
| Fala Upiorów (`attackdead`) | 3 tury za każdego martwego | upiory wylatują z martwych graczy |
| Pas (`skip`) | koniec tury bez dobierania | przeskok podświetlenia na następnego gracza |
| Ucieczka (`superskip`) | kończy wszystkie tury | jak Pas, ale mocniejszy rozbłysk |
| Veto! (`nope`) | blokuje akcję | pieczęć "ZABLOKOWANE" na karcie akcji, stos Veto |
| Wizja x3 (`see`) | podgląd 3 kart (prywatny) | z talii unoszą się 3 karty, zawartość tylko na telefonie |
| Szperacz (`dig`) | dobór z wyborem | karta z talii odwraca się i wraca albo wędruje do ręki |
| Datek (`favor`) | gracz oddaje kartę | karta leci między graczami |
| Kot x4 (`cat1`..`cat4`) | para kradnie, trójka nazywa kartę | kombo: 2-3 karty lecą, kradziona karta wraca do gracza |
| Odbicie (`clone`) | kopiuje kartę pod spodem | karta przeobraża się w poprzednią |
| Wróżka (`clair`) | pokazuje, gdzie schowano Lont | wizja na stole, tylko wskazanie pozycji |
| Ofiara dla Duchów (`feed`) | żywi oddają karty martwemu | karty lecą od żywych do martwego |
| Kopacz Mogił (`grave`) | karty martwych wracają do talii | karty wylatują z grobów, potem tasowanie (już jest) |

## Zdarzenia ogólne (jeszcze bez animacji)
rozdanie kart na starcie, dobranie karty, rzut karty na stos, zmiana tury, śmierć gracza, ożywienie, zwycięstwo.
