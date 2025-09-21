// app.js — Dashboard démo (vierge) : Agenda (semaine/mois), Kanban coloré,
// Sticky Notes, Streamdeck de raccourcis, bouton Reset demo.
(() => {
  // ===================== CONFIG =====================
  const SHOW_WEEKEND = false; // true pour afficher sam/dim
  const START_HOUR = 9; // 07:00
  const END_HOUR = 19; // 22:00
  const HOUR_PX = 48; // doit matcher le CSS (hauteur d'1h)

  // ===================== HELPERS =====================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (d) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const addDays = (d, n) => {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  };
  const mondayOf = (d) => {
    const r = new Date(d);
    const day = (r.getDay() + 6) % 7;
    r.setDate(r.getDate() - day);
    r.setHours(0, 0, 0, 0);
    return r;
  };
  const monthLabel = (d) =>
    d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const fmtDayShort = (d) =>
    d.toLocaleDateString("fr-FR", {
      weekday: "short",
      day: "2-digit",
      month: "short",
    });
  const uid = () =>
    Math.random().toString(36).slice(2) + Date.now().toString(36);
  const load = (k, f) => {
    try {
      return JSON.parse(localStorage.getItem(k) || "null") ?? f;
    } catch {
      return f;
    }
  };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const escapeHtml = (str) =>
    String(str).replace(
      /[&<>"']/g,
      (m) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;",
        }[m])
    );

  // ===================== STATE =====================
  const state = {
    view: "week",
    anchor: today(),
    events: load("md_events", []),
    tasks: load("md_tasks", []),
    notes: load("md_notes", []),
    shortcuts: load("md_shortcuts", null),
  };

  // ===================== DOM REFS =====================
  const calHead = $("#calHead"),
    calGrid = $("#calGrid"),
    dateLabel = $("#dateLabel");
  const eventOverlay = $("#eventOverlay"),
    eventForm = $("#eventForm");
  const taskOverlay = $("#taskOverlay"),
    taskForm = $("#taskForm");

  // ===================== CALENDAR =====================
  function renderCalendar() {
    state.view === "month" ? renderMonth() : renderWeek();
  }

  function renderWeek() {
    const monday = mondayOf(state.anchor);
    const daysCount = SHOW_WEEKEND ? 7 : 5;
    const end = addDays(monday, daysCount - 1);
    dateLabel.textContent = `${fmtDayShort(monday)} – ${end.toLocaleDateString(
      "fr-FR",
      { day: "2-digit", month: "short", year: "numeric" }
    )}`;

    // Entête (1 cellule vide = gouttière des heures)
    calHead.className = "cal-head";
    calHead.innerHTML =
      `<div class="head-cell" aria-hidden="true"></div>` +
      Array.from({ length: daysCount })
        .map((_, i) => {
          const d = addDays(monday, i);
          const isToday = isoDate(d) === isoDate(today());
          return `<div class="head-cell${isToday ? " today" : ""}">
          ${d.toLocaleDateString("fr-FR", {
            weekday: "short",
          })}&nbsp;<strong>${pad(d.getDate())}</strong>
        </div>`;
        })
        .join("");

    // Conteneur semaine
    calGrid.className = "cal-week-grid"; // important: enlève la grille du mois
    calGrid.innerHTML = "";
    const grid = document.createElement("div");
    grid.className = "time-grid";

    // Gouttière heures
    const gutter = document.createElement("div");
    gutter.className = "gutter";
    for (let h = START_HOUR; h < END_HOUR; h++) {
      const el = document.createElement("div");
      el.className = "hour";
      el.textContent = `${pad(h)}:00`;
      el.style.height = `${HOUR_PX}px`;
      gutter.appendChild(el);
    }
    grid.appendChild(gutter);

    // Colonnes jour
    for (let i = 0; i < daysCount; i++) {
      const d = addDays(monday, i),
        dayIso = isoDate(d);
      const col = document.createElement("div");
      col.className = "day-col";

      // Slots 30 min
      for (let h = START_HOUR; h < END_HOUR; h++) {
        const s1 = document.createElement("div");
        s1.className = "slot";
        s1.style.height = `${HOUR_PX / 2}px`;
        const s2 = document.createElement("div");
        s2.className = "slot";
        s2.style.height = `${HOUR_PX / 2}px`;
        col.appendChild(s1);
        col.appendChild(s2);
      }

      // Clic -> modale préremplie à l'heure
      col.addEventListener("click", (e) => {
        const rect = col.getBoundingClientRect();
        const y = e.clientY - rect.top;
        const steps = Math.round(y / (HOUR_PX / 2)); // demi-heures
        const minsFromStart = steps * 30;
        const sh = START_HOUR + Math.floor(minsFromStart / 60);
        const sm = minsFromStart % 60;
        const endMins = minsFromStart + 60; // durée par défaut: 1h
        const eh = START_HOUR + Math.floor(endMins / 60);
        const em = endMins % 60;
        openEventModal({
          date: dayIso,
          start: `${pad(sh)}:${pad(sm)}`,
          end: `${pad(eh)}:${pad(em)}`,
        });
      });

      // Placer les évènements du jour
      layoutDayEvents(
        col,
        state.events.filter((e) => e.date === dayIso)
      );

      grid.appendChild(col);
    }

    calGrid.appendChild(grid);
  }

  function layoutDayEvents(container, events) {
    const items = events
      .map((e) => {
        const [sh, sm] = (e.start || "00:00").split(":").map(Number);
        const [eh, em] = (e.end || "00:00").split(":").map(Number);
        const startMin = Math.max(sh * 60 + sm - START_HOUR * 60, 0);
        const endMin = Math.max(eh * 60 + em - START_HOUR * 60, startMin + 30);
        return { e, startMin, endMin };
      })
      .sort((a, b) => a.startMin - b.startMin);

    let lastEnd = -1,
      lane = 0;
    items.forEach((it) => {
      if (it.startMin < lastEnd) lane++;
      else {
        lane = 0;
        lastEnd = it.endMin;
      }
      const el = document.createElement("div");
      el.className = "event-block";
      el.dataset.color = it.e.color || "green";
      el.style.top = `${(it.startMin / 60) * HOUR_PX}px`;
      el.style.height = `${Math.max(
        24,
        ((it.endMin - it.startMin) / 60) * HOUR_PX
      )}px`;
      el.style.left = `${6 + lane * 10}px`;
      el.style.right = "6px";
      el.title = `${it.e.title} • ${it.e.start || ""}–${it.e.end || ""}`;
      el.textContent = `${it.e.start ? it.e.start + " " : ""}${it.e.title}`;
      container.appendChild(el);
    });
  }

  function renderMonth() {
    const first = new Date(
      state.anchor.getFullYear(),
      state.anchor.getMonth(),
      1
    );
    const start = mondayOf(first);
    const label = monthLabel(state.anchor);
    dateLabel.textContent = label.charAt(0).toUpperCase() + label.slice(1);

    calHead.className = "cal-month-head";
    calHead.innerHTML = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
      .map((d) => `<div class="tiny">${d}</div>`)
      .join("");

    calGrid.className = "cal-month-grid";
    calGrid.innerHTML = "";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i),
        dayIso = isoDate(d);
      const cell = document.createElement("div");
      cell.className =
        "day-cell" + (d.getMonth() !== state.anchor.getMonth() ? " muted" : "");
      const header = document.createElement("div");
      header.className = "day-header";
      const isToday = isoDate(d) === isoDate(today());
      header.innerHTML = `<span class="day-num${
        isToday ? " today" : ""
      }">${d.getDate()}</span>`;
      const list = document.createElement("div");
      list.className = "events";
      state.events
        .filter((e) => e.date === dayIso)
        .forEach((e) => {
          const pill = document.createElement("div");
          pill.className = "event-pill";
          pill.dataset.color = e.color || "green";
          pill.textContent = `${e.start ? e.start + " " : ""}${e.title}`;
          list.appendChild(pill);
        });
      cell.appendChild(header);
      cell.appendChild(list);
      cell.addEventListener("click", () => openEventModal({ date: dayIso }));
      calGrid.appendChild(cell);
    }
  }

  // ===================== SIDEBAR : Récap & Prochain =====================
  function renderSidebar() {
    const recap = $("#todayRecap"),
      next = $("#nextEvent");
    const dIso = isoDate(today());
    const eventsToday = state.events
      .filter((e) => e.date === dIso)
      .sort((a, b) => (a.start || "00:00").localeCompare(b.start || "00:00"));
    const tasksToday = state.tasks.filter((t) => t.due === dIso);

    recap.classList.toggle("empty", !(eventsToday.length || tasksToday.length));
    recap.innerHTML =
      eventsToday.length || tasksToday.length
        ? [
            ...eventsToday.map(
              (e) =>
                `<div class="item"><strong>📅 ${
                  e.title
                }</strong><div class="tiny">${e.start || ""}${
                  e.end ? "–" + e.end : ""
                }</div></div>`
            ),
            ...tasksToday.map(
              (t) =>
                `<div class="item"><strong>✅ ${t.title}</strong><div class="tiny">Échéance aujourd'hui (${t.statusLabel})</div></div>`
            ),
          ].join("")
        : "Aucun élément pour aujourd'hui.";

    const now = new Date();
    const upcoming = state.events
      .map((e) => ({ e, dt: new Date(`${e.date}T${e.start || "00:00"}:00`) }))
      .filter((x) => x.dt >= now)
      .sort((a, b) => a.dt - b.dt)[0];

    if (upcoming) {
      const d = upcoming.dt.toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
      next.classList.remove("empty");
      next.innerHTML = `<div class="item"><strong>${upcoming.e.title}</strong><div class="tiny">${d}</div></div>`;
    } else {
      next.classList.add("empty");
      next.textContent = "Aucun évènement à venir.";
    }
  }

  // ===================== KANBAN =====================
  const statusLabel = (s) =>
    s === "todo" ? "À faire" : s === "doing" ? "En cours" : "En attente";

  function taskCard(task) {
    const el = document.createElement("div");
    el.className = "task";
    el.draggable = true;
    el.id = task.id;
    el.dataset.color = task.color || "blue"; // Gestion (défaut)
    el.innerHTML = `
      <div class="row">
        <strong>${task.title}</strong>
        <button title="Supprimer" class="btn danger tiny-btn">✕</button>
      </div>
      <div class="meta">${
        task.due
          ? "Échéance " + new Date(task.due).toLocaleDateString("fr-FR")
          : "Sans échéance"
      } • ${task.statusLabel}</div>
    `;
    el.addEventListener("dragstart", (e) =>
      e.dataTransfer.setData("text/plain", task.id)
    );
    $(".tiny-btn", el).addEventListener("click", () => {
      state.tasks = state.tasks.filter((t) => t.id !== task.id);
      save("md_tasks", state.tasks);
      renderKanban();
      renderSidebar();
    });
    return el;
  }

  function renderKanban() {
    $$(".board .col").forEach((col) => {
      const status = col.dataset.status;
      const stack = $(".stack", col);
      stack.innerHTML = "";
      state.tasks
        .filter((t) => t.status === status)
        .forEach((task) => stack.appendChild(taskCard(task)));

      ["dragenter", "dragover"].forEach((ev) =>
        col.addEventListener(ev, (e) => {
          e.preventDefault();
          col.classList.add("drag-over");
        })
      );
      ["dragleave", "drop"].forEach((ev) =>
        col.addEventListener(ev, () => col.classList.remove("drag-over"))
      );
      col.addEventListener("drop", (e) => {
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain");
        const t = state.tasks.find((x) => x.id === id);
        if (!t) return;
        t.status = status;
        t.statusLabel = statusLabel(status);
        save("md_tasks", state.tasks);
        renderKanban();
        renderSidebar();
      });
    });
  }

  // ===================== STICKY NOTES =====================
  function renderNotes() {
    const grid = document.getElementById("notesGrid");
    if (!grid) return;
    if (!state.notes.length) {
      grid.classList.add("empty");
      grid.textContent = "Aucune note pour le moment.";
      return;
    }
    grid.classList.remove("empty");
    grid.innerHTML = "";
    state.notes.forEach((n) => {
      const card = document.createElement("div");
      card.className = `note ${n.color || "yellow"}`;
      card.setAttribute("contenteditable", "true");
      card.textContent = n.text;

      const tools = document.createElement("div");
      tools.className = "tools";
      const del = document.createElement("div");
      del.className = "icon";
      del.title = "Supprimer";
      del.textContent = "✕";
      tools.appendChild(del);
      card.appendChild(tools);

      card.addEventListener("input", () => {
        n.text = card.textContent.trim();
        save("md_notes", state.notes);
      });
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        state.notes = state.notes.filter((x) => x.id !== n.id);
        save("md_notes", state.notes);
        renderNotes();
      });

      grid.appendChild(card);
    });
  }

  function bindNotesUI() {
    const addBtn = document.getElementById("addNoteBtn");
    const addBox = document.getElementById("noteAdd");
    const txt = document.getElementById("noteText");
    const saveBtn = document.getElementById("saveNote");
    const cancel = document.getElementById("cancelNote");
    let color = "yellow";
    if (!addBtn) return;

    addBtn.addEventListener("click", () => {
      addBox.hidden = !addBox.hidden;
      if (!addBox.hidden) txt.focus();
    });
    cancel.addEventListener("click", () => {
      addBox.hidden = true;
      txt.value = "";
    });

    $$(".note-add .swatch").forEach((s) => {
      s.addEventListener("click", () => {
        $$(".note-add .swatch").forEach((x) => x.classList.remove("selected"));
        s.classList.add("selected");
        color = s.getAttribute("data-color");
      });
    });

    function commit() {
      const text = (txt.value || "").trim();
      if (!text) return;
      state.notes.unshift({ id: uid(), text, color });
      save("md_notes", state.notes);
      txt.value = "";
      addBox.hidden = true;
      renderNotes();
    }
    saveBtn.addEventListener("click", commit);
    txt.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) commit();
    });
  }

  // ===================== STREAMDECK =====================
  const DEFAULT_SHORTCUTS = [
    { id: "mail", label: "Mail", icon: "✉️", url: "mailto:" },
    {
      id: "linkedin",
      label: "LinkedIn",
      icon: "in",
      url: "https://www.linkedin.com/",
    },
    {
      id: "whatsapp",
      label: "WhatsApp",
      icon: "🟢",
      url: "https://web.whatsapp.com/",
    },
    {
      id: "word",
      label: "Word",
      icon: "📝",
      url: "https://www.office.com/launch/word",
    },
    {
      id: "excel",
      label: "Excel",
      icon: "📊",
      url: "https://www.office.com/launch/excel",
    },
    { id: "vscode", label: "VS Code", icon: "⌨️", url: "https://vscode.dev/" },
    { id: "figma", label: "Figma", icon: "🎨", url: "https://www.figma.com/" },
  ];

  function ensureShortcuts() {
    if (!state.shortcuts) {
      state.shortcuts = DEFAULT_SHORTCUTS;
      save("md_shortcuts", state.shortcuts);
    }
  }

  function renderDeck() {
    ensureShortcuts();
    const grid = document.getElementById("deckGrid");
    if (!grid) return;
    grid.innerHTML = "";
    state.shortcuts.forEach((s) => {
      const btn = document.createElement("a");
      btn.className = "deck-btn";
      btn.href = s.url;
      btn.target = "_blank";
      btn.rel = "noopener noreferrer";
      btn.innerHTML = `<div class="ico">${escapeHtml(
        s.icon
      )}</div><div class="lbl">${escapeHtml(s.label)}</div>`;
      grid.appendChild(btn);
    });
  }

  // ===================== MODALES =====================
  function openEventModal(prefill = {}) {
    eventOverlay.classList.add("open");
    eventOverlay.setAttribute("aria-hidden", "false");
    $("#evTitle").value = prefill.title || "";
    $("#evDate").value = prefill.date || isoDate(today());
    $("#evStart").value = prefill.start || "09:00";
    $("#evEnd").value = prefill.end || "10:00";
    $("#evColor").value = prefill.color || "green";
    $("#evDesc").value = prefill.desc || "";
    setTimeout(() => $("#evTitle").focus(), 0);
  }
  function closeEventModal() {
    eventOverlay.classList.remove("open");
    eventOverlay.setAttribute("aria-hidden", "true");
  }
  $("#addEventBtn").addEventListener("click", () =>
    openEventModal({ date: isoDate(state.anchor) })
  );
  $("#cancelEvent").addEventListener("click", closeEventModal);
  eventOverlay.addEventListener("click", (e) => {
    if (e.target === eventOverlay) closeEventModal();
  });
  eventForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(eventForm);
    const ev = Object.fromEntries(fd.entries());
    const obj = {
      id: uid(),
      title: ev.title.trim(),
      date: ev.date,
      start: ev.start || "",
      end: ev.end || "",
      color: ev.color,
      desc: ev.desc || "",
    };
    state.events.push(obj);
    save("md_events", state.events);
    closeEventModal();
    renderCalendar();
    renderSidebar();
  });

  function openTaskModal() {
    taskOverlay.classList.add("open");
    taskOverlay.setAttribute("aria-hidden", "false");
    $("#tkTitle").value = "";
    $("#tkStatus").value = "todo";
    $("#tkDue").value = "";
    $("#tkColor").value = "blue";
    setTimeout(() => $("#tkTitle").focus(), 0);
  }
  function closeTaskModal() {
    taskOverlay.classList.remove("open");
    taskOverlay.setAttribute("aria-hidden", "true");
  }
  $("#addTaskBtn").addEventListener("click", openTaskModal);
  $("#cancelTask").addEventListener("click", closeTaskModal);
  taskOverlay.addEventListener("click", (e) => {
    if (e.target === taskOverlay) closeTaskModal();
  });
  taskForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(taskForm);
    const data = Object.fromEntries(fd.entries());
    const t = {
      id: uid(),
      title: data.title.trim(),
      status: data.status,
      statusLabel: statusLabel(data.status),
      due: data.due || "",
      color: data.color || "blue",
    };
    state.tasks.push(t);
    save("md_tasks", state.tasks);
    closeTaskModal();
    renderKanban();
    renderSidebar();
  });

  // ===================== NAVIGATION CALENDRIER =====================
  $("#viewMonth").addEventListener("click", () => {
    state.view = "month";
    $("#viewMonth").classList.add("active");
    $("#viewWeek").classList.remove("active");
    renderCalendar();
  });
  $("#viewWeek").addEventListener("click", () => {
    state.view = "week";
    $("#viewWeek").classList.add("active");
    $("#viewMonth").classList.remove("active");
    renderCalendar();
  });
  $("#prevBtn").addEventListener("click", () => {
    state.view === "month"
      ? (state.anchor = new Date(
          state.anchor.getFullYear(),
          state.anchor.getMonth() - 1,
          1
        ))
      : (state.anchor = addDays(state.anchor, -7));
    renderCalendar();
  });
  $("#nextBtn").addEventListener("click", () => {
    state.view === "month"
      ? (state.anchor = new Date(
          state.anchor.getFullYear(),
          state.anchor.getMonth() + 1,
          1
        ))
      : (state.anchor = addDays(state.anchor, 7));
    renderCalendar();
  });
  $("#todayBtn").addEventListener("click", () => {
    state.anchor = today();
    renderCalendar();
  });

  // ===================== RESET DEMO =====================
  const resetBtn = $("#resetDemo");
  if (resetBtn)
    resetBtn.addEventListener("click", () => {
      if (
        !confirm(
          "Réinitialiser la démo ? Tous les évènements, tâches et widgets seront supprimés."
        )
      )
        return;
      ["md_events", "md_tasks", "md_notes", "md_shortcuts"].forEach((k) =>
        localStorage.removeItem(k)
      );
      state.events = [];
      state.tasks = [];
      state.notes = [];
      state.shortcuts = null;
      renderCalendar();
      renderKanban();
      renderSidebar();
      renderNotes();
      renderDeck();
    });

  // ===================== INIT =====================
  $("#viewWeek").classList.add("active");
  $("#viewMonth").classList.remove("active");
  renderCalendar();
  renderKanban();
  renderSidebar();
  renderNotes();
  bindNotesUI();
  renderDeck();
})();
