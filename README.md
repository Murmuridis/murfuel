# MurFuel — бензин 95 дешевле

Веб-страница и API (Cloudflare Pages, murfuel.pages.dev). Android-версия теперь раздел «Бензин» в приложении «Бродячие артисты» (репозиторий murspeed); отдельный APK не собирается. Исходный Flutter-код раздела лежит в `lib/` для справки.

(Было: Android-приложение и веб-страница с лучшей ценой на бензин 95 в Нидерландах, Бельгии, Германии и Франции.

Вкладки: **Лучшая цена** · **Рядом** (список в радиусе) · **Карта** · **Ещё**.
При нажатии на заправку — Waze, Google Maps или другой навигатор.

## Данные
| Страна | Источник | Точность |
|---|---|---|
| FR | prix-carburants.gouv.fr (data.economie.gouv.fr), Licence Ouverte 2.0 | официальные цены |
| DE | Tankerkönig / MTS-K, CC BY 4.0, радиус ≤ 25 км | официальные цены, нужен ключ |
| NL, BE | открытая карта ANWB | ориентир, ±0,10–0,25 € (помечено «≈») |
| NL, BE | ориентиры: CBS (средняя по стране), FOD Economie / Statbel (максимальная цена BE) | официально, но не по заправкам |

Если ANWB недоступен, заправки NL/BE берутся из OpenStreetMap (без цен).

## Развёртывание
1. Секреты репозитория: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `TANKERKOENIG_KEY`.
2. Push в `main`: `web.yml` публикует сайт, `build.yml` собирает APK и кладёт его в релиз `latest`.
3. Проверка источников: `https://murfuel.pages.dev/api/health`.

## API
- `/api/stations?lat=&lng=&r=&fuel=95|e10|e5` — заправки в радиусе, дешёвые сверху
- `/api/refs?fuel=` — официальные ориентиры по странам
- `/api/geocode?q=` — поиск места (Nominatim)
