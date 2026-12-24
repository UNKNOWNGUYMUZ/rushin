# Rusин

## Frontend

```powershell
npm install
npm run dev -- --host 127.0.0.1
```

## Backend

Скопируйте `.env.example` в `.env` при необходимости и запустите API. SQLite-файл создаётся автоматически в `data/rusin.sqlite`:

```powershell
npm run server:dev
```

API доступен на `http://127.0.0.1:3001`. SQLite не требует отдельного сервера. Файл `data/rusin.sqlite` не нужно коммитить.

## VK Mini App

Приложение определяет VK Launch Params и автоматически вызывает `VKWebAppInit`. Вне VK включается браузерный fallback для передачи текста и ссылки.

Для публикации создайте Mini App в VK, выберите тип `IFrame`, а в поле URL приложения укажите адрес развернутой сборки. Соберите production-файлы командой `npm run build`; содержимое папки `dist` загрузите на HTTPS-хостинг. Для VK Bridge нужен реальный домен с HTTPS.

### Настройки VK для этого проекта

- App ID: `54817117`
- IFrame URL: `https://ruseen.ru`
- Production-origin: `https://ruseen.ru`
- VK-пользователь загружается через `VKWebAppGetUserInfo`
- Партнёрские ссылки внутри VK открываются через `VKWebAppOpenLink`

### Подключение к VK

1. Откройте приложение `54817117` в VK Developer.
2. В настройках IFrame установите `https://ruseen.ru`.
3. Разрешите домен в настройках безопасности приложения.
4. Загрузите production-сборку на HTTPS-хостинг и запустите Express/API на том же домене.
5. Включите приложение в тестовом режиме и проверьте launch params `vk_app_id`, `vk_user_id`, `vk_platform`.

## GigaChat (LLM)

Единственный LLM-провайдер. Без ключей `/api/ai/generate` возвращает локальную сборку маршрута на основе ML-подбора (source: "local"). С ключами маршрут пишет GigaChat (source: "gigachat").

## Партнёрские ссылки

Отельный партнёр — Яндекс Путешествия (`YANDEX_TRAVEL_URL`), партнёрский переход формируется с `TRAVELPAYOUTS_MARKER`. Старая переменная `PARTNER_HOTELS_URL` не используется и удалена из `.env.example`. Билеты — Туту (`TUTU_AFFILIATE_URL`).

```dotenv
GIGACHAT_CLIENT_ID=<Client ID из личного кабинета GigaChat>
GIGACHAT_CLIENT_SECRET=<Client Secret>
GIGACHAT_SCOPE=GIGACHAT_API_PERS
GIGACHAT_MODEL=GigaChat
```

Альтернатива — готовый ключ авторизации: GIGACHAT_AUTH_KEY=<ключ>.

GigaChat использует сертификат НУЦ Минцифры. Корневой сертификат лежит в server/certs/russian_trusted_root_ca.pem и обязательно должен ехать вместе с кодом: без него TLS-соединение не установится.

## Деплой API на reg.ru (VPS)

ruseen.ru на GitHub Pages — только статика, API там работать не может. Бэкенд разворачивается на отдельный сервер, а фронтенд ходит к нему по адресу из `runtime-config.json`.

1. На VPS установите Node 24 или Docker.
2. Через Docker:
   `ash
   git clone https://github.com/UNKNOWNGUYMUZ/rushin.git && cd rushin
   cp .env.example .env   # впишите GIGACHAT_CLIENT_ID/SECRET, NODE_ENV=production, PORT
   docker build -t rusin-api . && docker run -d --restart=always -p 3001:3001 --env-file .env rusin-api
```
3. Без Docker:
   `ash
   npm ci && npm run build && npm start
```
4. Пробросьте порт наружу с HTTPS (nginx + Let's Encrypt, поддомен `api.ruseen.ru`).
5. В репозитории отредактируйте `public/runtime-config.json`:
```json
   { "apiBaseUrl": "https://api.ruseen.ru" }
```
6. Добавьте `https://api.ruseen.ru` в переменную `CLIENT_ORIGIN` на сервере (CORS; `ruseen.ru` уже разрешён).
7. Пересоберите фронтенд и опубликуйте на GitHub Pages.

Данные SQLite хранятся в `data/` — при пересоздании контейнера смонтируйте эту папку томом.
