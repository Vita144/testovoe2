const state = {
  view: "day",
  anchorDate: startOfDay(new Date()),
  employees: [],
};

const els = {
  meetingForm: document.getElementById("meeting-form"),
  employeeForm: document.getElementById("employee-form"),
  participantsList: document.getElementById("participants-list"),
  formMessage: document.getElementById("form-message"),
  employeeMessage: document.getElementById("employee-message"),
  meetingsContainer: document.getElementById("meetings-container"),
  rangeLabel: document.getElementById("range-label"),
  anchorDate: document.getElementById("anchor-date"),
  tabs: document.querySelectorAll(".tab"),
  prevBtn: document.getElementById("prev-btn"),
  nextBtn: document.getElementById("next-btn"),
  todayBtn: document.getElementById("today-btn"),
  startsAt: document.getElementById("starts-at"),
  endsAt: document.getElementById("ends-at"),
};

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function toDateInputValue(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toDatetimeLocalValue(date) {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const h = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

function formatTimeRange(startsAt, endsAt) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const datePart = start.toLocaleDateString("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "long",
  });
  const timePart = `${start.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  })}–${end.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
  return `${datePart}, ${timePart}`;
}

function showMessage(el, text, type) {
  el.hidden = false;
  el.textContent = text;
  el.className = `message ${type}`;
}

function hideMessage(el) {
  el.hidden = true;
  el.textContent = "";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail = data.detail;
    if (typeof detail === "object" && detail.conflicts) {
      throw new Error(detail.conflicts.join("\n"));
    }
    throw new Error(
      typeof detail === "string" ? detail : detail?.message || "Ошибка запроса"
    );
  }

  return data;
}

function renderParticipants() {
  els.participantsList.innerHTML = state.employees
    .map(
      (emp) => `
      <label class="participant-item">
        <span class="participant-name">${escapeHtml(emp.name)}</span>
        <input type="checkbox" name="participant" value="${emp.id}">
      </label>`
    )
    .join("");
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function renderMeetingCard(meeting) {
  const title = meeting.title || "Без названия";
  const participants = meeting.participants
    .map((p) => `<span class="chip">${escapeHtml(p.name)}</span>`)
    .join("");

  return `
    <article class="meeting-card" data-meeting-id="${meeting.id}">
      <div class="meeting-card-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="btn-delete" data-meeting-id="${meeting.id}" aria-label="Удалить встречу">×</button>
      </div>
      <div class="meeting-time">${formatTimeRange(meeting.starts_at, meeting.ends_at)}</div>
      <div class="meeting-participants">${participants}</div>
    </article>`;
}

function groupMeetingsByDay(meetings) {
  const groups = new Map();
  for (const meeting of meetings) {
    const dayKey = new Date(meeting.starts_at).toDateString();
    if (!groups.has(dayKey)) {
      groups.set(dayKey, []);
    }
    groups.get(dayKey).push(meeting);
  }
  return groups;
}

function renderMeetings(data) {
  const { meetings, from, to, view } = data;

  const fromDate = new Date(from);
  const toDate = new Date(to);

  if (view === "day") {
    els.rangeLabel.textContent = fromDate.toLocaleDateString("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } else {
    const endDisplay = new Date(toDate.getTime() - 1);
    els.rangeLabel.textContent = `${fromDate.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
    })} — ${endDisplay.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })}`;
  }

  if (!meetings.length) {
    els.meetingsContainer.innerHTML =
      '<div class="empty-state">На выбранный период встреч нет</div>';
    return;
  }

  if (view === "day") {
    els.meetingsContainer.innerHTML = meetings.map(renderMeetingCard).join("");
    return;
  }

  const groups = groupMeetingsByDay(meetings);
  els.meetingsContainer.innerHTML = `<div class="week-grid">${Array.from(groups.entries())
    .map(([dayKey, dayMeetings]) => {
      const dayTitle = new Date(dayKey).toLocaleDateString("ru-RU", {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
      return `
        <section class="day-group">
          <h4>${dayTitle}</h4>
          ${dayMeetings.map(renderMeetingCard).join("")}
        </section>`;
    })
    .join("")}</div>`;
}

async function loadEmployees() {
  state.employees = await api("/api/employees");
  renderParticipants();
}

async function loadMeetings() {
  const dateParam = toDateInputValue(state.anchorDate);
  const data = await api(`/api/meetings/range?view=${state.view}&date=${dateParam}`);
  renderMeetings(data);
}

function setDefaultMeetingTimes() {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);

  const end = new Date(now);
  end.setHours(end.getHours() + 1);

  els.startsAt.value = toDatetimeLocalValue(now);
  els.endsAt.value = toDatetimeLocalValue(end);
}

async function deleteMeeting(btn) {
  const card = btn.closest(".meeting-card");
  const title = card?.querySelector("h3")?.textContent || "встречу";
  if (!confirm(`Удалить «${title}»?`)) return;

  try {
    await api(`/api/meetings/${btn.dataset.meetingId}`, { method: "DELETE" });
    await loadMeetings();
  } catch (error) {
    alert(error.message);
  }
}

els.meetingsContainer.addEventListener("click", (event) => {
  const btn = event.target.closest(".btn-delete");
  if (!btn) return;
  deleteMeeting(btn);
});

els.meetingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage(els.formMessage);

  const participantIds = Array.from(
    document.querySelectorAll('input[name="participant"]:checked')
  ).map((input) => Number(input.value));

  if (!participantIds.length) {
    showMessage(els.formMessage, "Выберите хотя бы одного участника", "error");
    return;
  }

  const payload = {
    title: document.getElementById("title").value.trim(),
    starts_at: new Date(els.startsAt.value).toISOString(),
    ends_at: new Date(els.endsAt.value).toISOString(),
    participant_ids: participantIds,
  };

  try {
    await api("/api/meetings", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    showMessage(els.formMessage, "Встреча создана", "success");
    els.meetingForm.reset();
    setDefaultMeetingTimes();
    document.querySelectorAll('input[name="participant"]').forEach((cb) => {
      cb.checked = false;
    });
    await loadMeetings();
  } catch (error) {
    showMessage(els.formMessage, error.message, "error");
  }
});

els.employeeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage(els.employeeMessage);

  const name = document.getElementById("employee-name").value.trim();
  try {
    await api("/api/employees", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    showMessage(els.employeeMessage, `Сотрудник «${name}» добавлен`, "success");
    els.employeeForm.reset();
    await loadEmployees();
  } catch (error) {
    showMessage(els.employeeMessage, error.message, "error");
  }
});

els.tabs.forEach((tab) => {
  tab.addEventListener("click", async () => {
    els.tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.view = tab.dataset.view;
    await loadMeetings();
  });
});

els.anchorDate.value = toDateInputValue(state.anchorDate);
els.anchorDate.addEventListener("change", async () => {
  state.anchorDate = startOfDay(new Date(els.anchorDate.value + "T00:00:00"));
  await loadMeetings();
});

els.prevBtn.addEventListener("click", async () => {
  const delta = state.view === "day" ? 1 : 7;
  state.anchorDate.setDate(state.anchorDate.getDate() - delta);
  els.anchorDate.value = toDateInputValue(state.anchorDate);
  await loadMeetings();
});

els.nextBtn.addEventListener("click", async () => {
  const delta = state.view === "day" ? 1 : 7;
  state.anchorDate.setDate(state.anchorDate.getDate() + delta);
  els.anchorDate.value = toDateInputValue(state.anchorDate);
  await loadMeetings();
});

els.todayBtn.addEventListener("click", async () => {
  state.anchorDate = startOfDay(new Date());
  els.anchorDate.value = toDateInputValue(state.anchorDate);
  await loadMeetings();
});

async function init() {
  setDefaultMeetingTimes();
  await loadEmployees();
  await loadMeetings();
}

init();
