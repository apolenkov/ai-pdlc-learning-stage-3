> **Архив: репозиторий перенесён.** Комплект «Шаг 3. Изменение в OpenSpec (поздний старт)» теперь — папка [`stages/stage-3`](https://github.com/apolenkov/ai-pdlc-learning-site/tree/main/stages/stage-3) репозитория курса [ai-pdlc-learning-site](https://github.com/apolenkov/ai-pdlc-learning-site). Здесь правки больше не принимаются.
>
> История сохранена целиком: коммиты в новом репозитории те же, с теми же хэшами, поэтому адреса вида `…/tree/<хэш>` и команды из гайдов работают. Как получить комплект отдельным репозиторием (GitHub или GitLab), не делая fork всего репозитория курса, — в [инструкции](https://github.com/apolenkov/ai-pdlc-learning-site/blob/main/stages/README.md#получите-комплект-отдельным-репозиторием).
>
> Здесь остаются теги `v1.0.0`, `v1.0.1` и релиз с демонстрационным GIF.
>
> **Archived: this repository moved.** The kit "Step 3. A change in OpenSpec (late start)" is now the folder [`stages/stage-3`](https://github.com/apolenkov/ai-pdlc-learning-site/tree/main/stages/stage-3) of the course repository [ai-pdlc-learning-site](https://github.com/apolenkov/ai-pdlc-learning-site). Changes are no longer accepted here. The history is kept as it was: the commits in the new repository are the same, with the same hashes. To use the kit as a repository of its own without forking the whole course repository, see the [instructions](https://github.com/apolenkov/ai-pdlc-learning-site/blob/main/stages/README.md#получите-комплект-отдельным-репозиторием). The tags `v1.0.0` and `v1.0.1` and the release with the demo GIF stay here.

# Шаг 3. Изменение в OpenSpec: самостоятельный старт

> **In English.** Step 3 of AI PDLC Learning, a Russian course on spec-driven work with AI: a TypeScript loan calculator and its OpenSpec baseline. Overview, design decisions and checks: [README.en.md](README.en.md).

Готовый репозиторий с приложением, baseline spec, обращением, шаблоном intent и разобранным примером для самостоятельного старта шага 3. В маршруте курса это обязательный шаг после шага 2 «Проверяем и согласуем» и перед шагом 4.

![Калькулятор и OpenSpec](https://github.com/apolenkov/ai-pdlc-learning-stage-3/releases/download/c1338-demo-2026-12-10/ai-pdlc-learning-stage-3-demo.gif)

- **Шаг курса:** [Шаг 3. Изменение в OpenSpec](https://apolenkov.github.io/ai-pdlc-learning-site/guides/s3-openspec.html).
- **Вход:** два варианта: продолжение в прежнем checkout stage-1 после шага 2 (по странице шага 3) или самостоятельный старт из этого репозитория: готовое приложение, baseline spec, [обращение и ответы](request-and-answers.md), [шаблон intent](intent-template.md) и [разобранный пример](examples/clear-calculation-result.md). Рабочий intent вы создаёте сами.
- **Действие:** вручную подготовить активный Change `add-reset-and-years-term` в OpenSpec и отправить его на review; код и runtime-тесты не меняются, Apply не выполняется.
- **Результат:** MR/PR с Change из ветки `course/your_login/stage-3-reset-years` в `course/your_login/stage-3-base` вашего fork, одобренный владельцем продукта.

**С чего начать.** На GitHub нажмите **Fork**. Если вы работаете в GitLab, создайте проект через **New project → Import project → Repository by URL** и вставьте адрес `https://github.com/apolenkov/ai-pdlc-learning-stage-3.git`.

## 1. Подготовьте отдельный checkout

Раздел перенесён в отдельный файл из-за лимита размера README: [README/01-checkout.md](README/01-checkout.md).

## 2. Сверьте baseline

Прочитайте `AGENTS.md`, `openspec/config.yaml`, main spec, `src/calculator.ts`, `src/calculator-form.ts`, `test/calculator.test.ts`, `test/calculator-form.test.ts` и шаблон матрицы. Код читается только как доказательство текущего поведения.

В проводнике VS Code создайте папку `docs/course` и скопируйте в неё файл `docs/templates/requirements-traceability.md` (терминальный эквивалент — в блоке «Через терминал»).

Исходное состояние содержит только подтверждённое поведение. Всё новое остаётся в активном Change с незавершённой задачей и точной проверкой. Если код противоречит тексту, зафиксируйте разрыв и остановитесь; не реализуйте функцию ради зелёной документальной проверки.

## 3. Подготовьте Change вручную

R3 — ручное упражнение. Используйте native CLI и [официальную справку OpenSpec CLI](https://github.com/Fission-AI/OpenSpec/blob/main/docs/cli.md); ИИ не обязателен.

```bash
npm exec openspec -- status --json
if [ -d openspec/changes/add-reset-and-years-term ]; then
  printf '%s\n' 'Продолжаем существующий add-reset-and-years-term'
else
  npm exec openspec -- new change add-reset-and-years-term --schema spec-driven
fi
npm exec openspec -- status --change add-reset-and-years-term --json
npm exec openspec -- instructions proposal --change add-reset-and-years-term --json
npm exec openspec -- instructions specs --change add-reset-and-years-term --json
npm exec openspec -- instructions design --change add-reset-and-years-term --json
npm exec openspec -- instructions tasks --change add-reset-and-years-term --json
```

Проверка каталога создаёт Change ровно один раз. Если он уже существует частично, команда `new change` не вызывается: продолжайте по `status` и `instructions`, не создавая дубликат. Нужны `proposal.md`, delta spec и `tasks.md`. Проверьте четыре признака для `design.md`: данные, интеграции, безопасность, производительность. В этом упражнении ни один не затронут, поэтому `design.md` не нужен; причину запишите в `proposal.md`. Файл `design.md` создаёте только если признак затронут. Для каждого нового требования сохраните scenario, отдельную task `- [ ]` и проверяемый результат. Не переносите reset и режим лет в main spec как реализованное поведение, не закрывайте задачи и не запускайте Apply.

## 4. Проверьте и сохраните результат планирования

Во встроенном терминале VS Code проверьте Change и рабочее дерево:

```bash
npm exec openspec -- status --change add-reset-and-years-term --json
npm exec openspec -- validate add-reset-and-years-term --strict
npm run check
git diff --check
git status --short
```

Пересчитайте требования, сценарии и незавершённые задачи по файлам. Зелёный `validate` доказывает структуру, но не полноту договора и не реализацию.

Для самостоятельного старта сохраните созданный `intents/clear-calculation-result.md` рядом с `docs/course/requirements-traceability.md` и `openspec/changes/add-reset-and-years-term`: прочитайте весь diff — двойной щелчок по файлу открывает сравнение — добавьте только эти документы в staged (`git add intents/clear-calculation-result.md docs/course/requirements-traceability.md openspec/changes/add-reset-and-years-term`), ещё раз прочитайте staged diff (`git diff --cached`), введите сообщение `docs: propose reset and year-based term` и нажмите **Commit** (`git commit -m "docs: propose reset and year-based term"`). Если вы продолжили уже существующую личную историю, используйте ранее принятый intent, не создавая копию.

Отправьте обе личные ветки в ваш fork: выберите каждую ветку в строке состояния и нажмите **Publish Branch** (или **Push**) — обе уходят через уже настроенный `origin`. Для `course/your_login/stage-3-base` команда `git push -u origin course/your_login/stage-3-base`, для `course/your_login/stage-3-reset-years` — `git push -u origin course/your_login/stage-3-reset-years`. Откройте MR внутри этого fork: planning MR имеет source `course/your_login/stage-3-reset-years` и target `course/your_login/stage-3-base`, не общую `main`. Если платформа предлагает target в исходном репозитории курса, смените его на свой fork. Правило одобрения — в [AGENTS.md](AGENTS.md). После одобрения MR можно смёржить в личную base-ветку fork; в общую `main` не сливайте. В собственном репозитории следуйте его правилам. Полный SHA планирования запишите из блока «Через терминал», только если его требуют для передачи или организаторы.

Проверьте фактические файлы и верните конкретное замечание при расхождении формулы, сброса, сценариев или задач. После исправления повторите проверку. Получите одобрение владельца продукта по актуальной версии до передачи.

## Через терминал · точные команды

Основной маршрут выше выполняется в браузере и VS Code. Команды ниже — для сверки состояния, восстановления и тех, кто сознательно работает в терминале.

<details><summary>Развернуть точные команды</summary>

Clone своей копии (для GitLab — по адресу вашего проекта), проверка `origin` и обе личные ветки (эквивалент шага 1):

```bash
git clone https://github.com/your_login/ai-pdlc-learning-stage-3.git
cd ai-pdlc-learning-stage-3
git remote get-url origin
git switch -c course/your_login/stage-3-base
npm ci
git status --short --branch
npm run check
git switch -c course/your_login/stage-3-reset-years
git status --short --branch
```

Копия матрицы прослеживаемости (эквивалент шага 2):

```bash
mkdir -p docs/course
cp docs/templates/requirements-traceability.md docs/course/requirements-traceability.md
```

Коммит планирования и отправка обеих веток (эквивалент шага 4):

```bash
git add intents/clear-calculation-result.md \
  docs/course/requirements-traceability.md \
  openspec/changes/add-reset-and-years-term
git diff --cached
git status --short
git commit -m "docs: propose reset and year-based term"
git push -u origin course/your_login/stage-3-base
git push -u origin course/your_login/stage-3-reset-years
```

Полный SHA планирования — одобренный коммит рабочей ветки на сервере:

```bash
git fetch origin
git rev-parse origin/course/your_login/stage-3-reset-years
```

</details>

## Как сделан проект

Автор сливает pull request; в части коммитов соавторами указаны ИИ-агенты (Claude, Devin). Числа, даты и записанные решения: [docs/how-it-was-made.md](docs/how-it-was-made.md).

## Передача в шаги 4–5

R4 выполняется в отдельном личном product-meta checkout. Передаются полный SHA планирования, все фактические main specs (включая допустимый пустой набор), все активные Changes целиком и их незавершённые задачи. SHA планирования фиксирует источник требований, service pin — версию приложения; они проверяются независимо. Репозитории или SHA могут совпасть либо различаться, и один SHA нельзя подменять другим.

В product-meta planning хранится в Store; `.workspace` — закреплённый read-only контекст, не место редактирования требований или кода. Подробный договор — в [практикуме передачи](docs/developer-handoff.md).

Завершённая R3 означает согласованный пакет планирования. Проверки исходного состояния сохраняются, но реализация будущих задач не требуется для завершения шага.
