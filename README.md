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

## Yandex AI

Без ключа endpoint `/api/ai/generate` возвращает безопасный demo-маршрут. Для реальной генерации задайте серверные переменные:

```dotenv
YANDEX_API_KEY=<API-ключ сервисного аккаунта>
YANDEX_FOLDER_ID=<ID каталога Yandex Cloud>
YANDEX_MODEL_URI=<необязательно, URI модели>
```

Ключи задаются только в `.env` backend-процесса и не передаются frontend. Рекомендуемый формат модели:

```text
gpt://<folder-id>/yandexgpt/latest
```

## Партнёры

Каталог переходов хранится в backend-переменных:

```dotenv
PARTNER_HOTELS_URL=https://www.booking.com/
PARTNER_TICKETS_URL=https://www.tutu.ru/
PARTNER_EXCURSIONS_URL=https://experience.tripster.ru/
```

Приложение открывает партнёра через backend endpoint и фиксирует только категорию, название партнёра и название демо-предложения. Платёжные и персональные данные не передаются.

### Реальные партнёры

Для Яндекс Путешествий, Travelpayouts и Туту нужны официальные partner credentials. API и booking-транзакции не включены до предоставления доступов:

```dotenv
YANDEX_TRAVEL_URL=https://travel.yandex.ru/
TRAVELPAYOUTS_MARKER=
TRAVELPAYOUTS_API_TOKEN=
TUTU_AFFILIATE_URL=https://www.tutu.ru/
```

## Production на Windows

Фронтенд собирается в `dist`, а production-сервер Express отдаёт файлы приложения и API на одном порту:

```powershell
npm run build
$env:NODE_ENV="production"
$env:PORT="3001"
npm start
```

Или запустите `scripts/start-windows.ps1`.

Domain: `ruseen.ru`. Для HTTPS нужен reverse proxy с сертификатом. Пример конфигурации nginx приведён в `scripts/nginx-windows.conf.example`. После получения SSL-сертификата проксируйте все запросы на `127.0.0.1:3001`.
