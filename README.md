# Планировщик встреч

Веб-инструмент для команды: добавление встреч и просмотр расписания на день или неделю

## Скриншоты
<img width="1090" height="798" alt="image" src="https://github.com/user-attachments/assets/ab8c711a-5fe6-4bc1-8936-feab3adc856a" />
<img width="1220" height="811" alt="image" src="https://github.com/user-attachments/assets/5ce25b70-e018-4829-bfe2-c7233847d0bb" />


## Возможности

- **Создание встречи** — название, время начала/окончания, список участников
- **Просмотр расписания** — режимы «День» и «Неделя», навигация по датам
- **Проверка конфликтов** — нельзя создать встречу, если хотя бы один участник уже занят в это время
- **Сотрудники** — предзаполненный список + возможность добавить нового

## Стек

- **Backend:** Python, FastAPI, SQLite
- **Frontend:** HTML, CSS, JavaScript (без сборщика)

## Запуск

```bash
# 1. Создать и активировать виртуальное окружение
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # Linux / macOS

# 2. Установить зависимости
pip install -r requirements.txt

# 3. Запустить сервер
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Откройте в браузере: **http://localhost:8000**

## API

| Метод | Путь | Описание |
|-------|------|----------|
| GET | `/api/employees` | Список сотрудников |
| POST | `/api/employees` | Добавить сотрудника |
| GET | `/api/meetings?from=&to=` | Встречи в интервале |
| GET | `/api/meetings/range?view=day\|week&date=` | Удобный просмотр день/неделя |
| POST | `/api/meetings` | Создать встречу |

При конфликте `POST /api/meetings` возвращает **409** с перечислением пересечений.

## Логика конфликтов

Два интервала пересекаются, если `start_A < end_B` и `end_A > start_B`. При создании встречи проверяются все выбранные участники; если у кого-то уже есть встреча в этом интервале — запрос отклоняется.

## Структура проекта


```
app/
  main.py       — API и маршруты
  database.py   — SQLite, инициализация
  schemas.py    — Pydantic-модели
static/
  index.html    — интерфейс
  style.css
  app.js
requirements.txt
```

