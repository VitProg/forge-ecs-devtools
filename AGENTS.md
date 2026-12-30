# Работа над ForgeECS DevTools

- Общение с пользователем — на русском; имена API/пакетов сохраняются.
- Сначала читать README, актуальный implementation plan в `docs` и чеклист назначенной T-задачи.
- В плане 38 самостоятельных задач. Вложенные технические чеклисты не превращать обратно в 108 отдельных назначений.
- По актуальному запросу пользователя implementation-сабагенты используют `gpt-6-luna`, reasoning `medium`, максимум три одновременно. Родитель интегрирует связанные задачи и ведёт внешние публикации.
- Пользователь проверяет Chrome после завершения всей разработки. T09 не является остановкой или запросом промежуточного подтверждения.
- Перед работой согласовать владение shared protocol/exports/manifests/lockfile/composition root. Не править один файл параллельно.
- Adapter-first: известные descriptors/readers/providers регистрируются явно. Не читать private core storage через casts/reflection и не monkeypatch-ить gameplay.
- Core не зависит от DevTools/protocol/Chrome. Изменения core только по доказанному gap и отдельному typed контракту, с regression/overhead/production проверками.
- Entity identity включает world/session/epoch/generation; numeric ID сам по себе недостаточен.
- Polling observations не выдавать за exact runtime history. Timing измеряет реальный callback, не время UI polling.
- Production не регистрирует bridge/sinks и не включает runtime instrumentation. Проверять все chunks, не только выключенное UI.
- Не создавать и не вести NOTES_CONTEXT. Статус и evidence фиксировать в плане/репозитории.
- Для docs-only изменений проверять локальные ссылки, уникальность/зависимости задач и `git diff --check`. После появления кода использовать реальные scripts проекта и тесты назначенной функции.
- Не заявлять готовность runtime/extension по одним документам. Build/test не должны автоматически публиковать npm/store/docs.
