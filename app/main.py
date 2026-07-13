from datetime import datetime, timedelta
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.database import db_session, init_db
from app.schemas import EmployeeCreate, EmployeeOut, MeetingCreate, MeetingOut, ParticipantOut

import os

app = FastAPI(title="Планировщик встреч", version="1.0.0")

STATIC_PATH = os.path.join(os.path.dirname(__file__), "..", "static")


@app.on_event("startup")
def on_startup() -> None:
    init_db()


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value)


def _meeting_from_row(row, participants: list[ParticipantOut]) -> MeetingOut:
    return MeetingOut(
        id=row["id"],
        title=row["title"],
        starts_at=_parse_dt(row["starts_at"]),
        ends_at=_parse_dt(row["ends_at"]),
        participants=participants,
    )


def _fetch_participants(conn, meeting_id: int) -> list[ParticipantOut]:
    rows = conn.execute(
        """
        SELECT e.id, e.name
        FROM meeting_participants mp
        JOIN employees e ON e.id = mp.employee_id
        WHERE mp.meeting_id = ?
        ORDER BY e.name
        """,
        (meeting_id,),
    ).fetchall()
    return [ParticipantOut(id=r["id"], name=r["name"]) for r in rows]


def _find_conflicts(
    conn,
    participant_ids: list[int],
    starts_at: datetime,
    ends_at: datetime,
    exclude_meeting_id: int | None = None,
) -> list[dict]:
    """Return meetings that overlap with the requested slot for any participant."""
    placeholders = ",".join("?" * len(participant_ids))
    params: list = list(participant_ids) + [ends_at.isoformat(), starts_at.isoformat()]

    exclude_clause = ""
    if exclude_meeting_id is not None:
        exclude_clause = "AND m.id != ?"
        params.append(exclude_meeting_id)

    rows = conn.execute(
        f"""
        SELECT DISTINCT m.id, m.title, m.starts_at, m.ends_at, e.id AS employee_id, e.name AS employee_name
        FROM meetings m
        JOIN meeting_participants mp ON mp.meeting_id = m.id
        JOIN employees e ON e.id = mp.employee_id
        WHERE mp.employee_id IN ({placeholders})
          AND m.starts_at < ?
          AND m.ends_at > ?
          {exclude_clause}
        ORDER BY m.starts_at
        """,
        params,
    ).fetchall()

    return [dict(r) for r in rows]


@app.get("/")
def index():
    return FileResponse(os.path.join(STATIC_PATH, "index.html"))


@app.get("/api/employees", response_model=list[EmployeeOut])
def list_employees():
    with db_session() as conn:
        rows = conn.execute("SELECT id, name FROM employees ORDER BY name").fetchall()
        return [EmployeeOut(id=r["id"], name=r["name"]) for r in rows]


@app.post("/api/employees", response_model=EmployeeOut, status_code=201)
def create_employee(payload: EmployeeCreate):
    with db_session() as conn:
        try:
            cursor = conn.execute(
                "INSERT INTO employees (name) VALUES (?)",
                (payload.name,),
            )
        except Exception as exc:
            if "UNIQUE" in str(exc):
                raise HTTPException(status_code=409, detail="Сотрудник с таким именем уже существует")
            raise
        return EmployeeOut(id=cursor.lastrowid, name=payload.name)


@app.get("/api/meetings", response_model=list[MeetingOut])
def list_meetings(
    from_dt: datetime = Query(..., alias="from"),
    to_dt: datetime = Query(..., alias="to"),
):
    if to_dt <= from_dt:
        raise HTTPException(status_code=400, detail="Параметр 'to' должен быть позже 'from'")

    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT id, title, starts_at, ends_at
            FROM meetings
            WHERE starts_at < ? AND ends_at > ?
            ORDER BY starts_at
            """,
            (to_dt.isoformat(), from_dt.isoformat()),
        ).fetchall()

        result = []
        for row in rows:
            participants = _fetch_participants(conn, row["id"])
            result.append(_meeting_from_row(row, participants))
        return result


@app.post("/api/meetings", response_model=MeetingOut, status_code=201)
def create_meeting(payload: MeetingCreate):
    with db_session() as conn:
        existing_ids = {
            r["id"]
            for r in conn.execute(
                f"SELECT id FROM employees WHERE id IN ({','.join('?' * len(payload.participant_ids))})",
                payload.participant_ids,
            ).fetchall()
        }
        missing = set(payload.participant_ids) - existing_ids
        if missing:
            raise HTTPException(
                status_code=400,
                detail=f"Не найдены сотрудники с id: {sorted(missing)}",
            )

        conflicts = _find_conflicts(
            conn,
            payload.participant_ids,
            payload.starts_at,
            payload.ends_at,
        )
        if conflicts:
            details = []
            for c in conflicts:
                start = _parse_dt(c["starts_at"]).strftime("%d.%m.%Y %H:%M")
                end = _parse_dt(c["ends_at"]).strftime("%H:%M")
                title = c["title"] or "Без названия"
                details.append(
                    f"{c['employee_name']} уже занят(а): «{title}» ({start}–{end})"
                )
            raise HTTPException(
                status_code=409,
                detail={"message": "Конфликт расписания", "conflicts": details},
            )

        cursor = conn.execute(
            "INSERT INTO meetings (title, starts_at, ends_at) VALUES (?, ?, ?)",
            (payload.title, payload.starts_at.isoformat(), payload.ends_at.isoformat()),
        )
        meeting_id = cursor.lastrowid

        conn.executemany(
            "INSERT INTO meeting_participants (meeting_id, employee_id) VALUES (?, ?)",
            [(meeting_id, pid) for pid in payload.participant_ids],
        )

        row = conn.execute(
            "SELECT id, title, starts_at, ends_at FROM meetings WHERE id = ?",
            (meeting_id,),
        ).fetchone()
        participants = _fetch_participants(conn, meeting_id)
        return _meeting_from_row(row, participants)


@app.delete("/api/meetings/{meeting_id}", status_code=204)
def delete_meeting(meeting_id: int):
    with db_session() as conn:
        row = conn.execute(
            "SELECT id FROM meetings WHERE id = ?",
            (meeting_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Встреча не найдена")

        conn.execute("DELETE FROM meetings WHERE id = ?", (meeting_id,))


@app.get("/api/meetings/range")
def meetings_range(
    view: Literal["day", "week"] = "day",
    date: datetime | None = None,
):
    """Convenience endpoint for day/week views."""
    anchor = date or datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)

    if view == "day":
        from_dt = anchor
        to_dt = anchor + timedelta(days=1)
    else:
        # Week starts on Monday
        weekday = anchor.weekday()
        from_dt = anchor - timedelta(days=weekday)
        to_dt = from_dt + timedelta(days=7)

    meetings = list_meetings(from_dt=from_dt, to_dt=to_dt)
    return {
        "view": view,
        "from": from_dt.isoformat(),
        "to": to_dt.isoformat(),
        "meetings": meetings,
    }


app.mount("/static", StaticFiles(directory=STATIC_PATH), name="static")
