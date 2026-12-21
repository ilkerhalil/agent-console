/* Agent Console: read-only run list + stop button. Talks only to platform-api. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = {
    api: params.get("api") || localStorage.getItem("agentConsole.api") || "http://127.0.0.1:8401",
    token: params.get("token") || sessionStorage.getItem("agentConsole.token") || "",
    approver: localStorage.getItem("agentConsole.approver") || "console-user",
    tasks: [],
  };
  let selectedTask = null;
  const TERMINAL = new Set(["tamamlandi", "basarisiz", "durduruldu", "iptal_edildi", "reddedildi", "onay_bekliyor"]);

  function headers() {
    return state.token ? { Authorization: "Bearer " + state.token } : {};
  }

  async function api(path, options = {}) {
    const res = await fetch(state.api.replace(/\/$/, "") + path, {
      ...options,
      headers: { ...headers(), ...(options.headers || {}) },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(res.status + " " + text.slice(0, 160));
    }
    return res.json();
  }

  function setMsg(text) {
    $("msg").textContent = text;
  }

  function render() {
    const tbody = $("rows");
    tbody.replaceChildren();
    for (const t of state.tasks) {
      const tr = document.createElement("tr");
      for (const value of [t.trace_id, t.agent, t.version, t.status, t.input, "$" + Number(t.cost_usd || 0).toFixed(4)]) {
        const td = document.createElement("td");
        td.textContent = String(value ?? "");
        if (value === t.status) td.className = "status";
        tr.appendChild(td);
      }
      const actions = document.createElement("td");
      const view = document.createElement("button");
      view.type = "button";
      view.textContent = "Detay";
      view.addEventListener("click", () => showDetail(t));
      actions.appendChild(view);
      if (!TERMINAL.has(t.status)) {
        const stop = document.createElement("button");
        stop.type = "button";
        stop.className = "danger";
        stop.textContent = "Durdur";
        stop.addEventListener("click", () => cancel(t.trace_id));
        actions.appendChild(stop);
      }
      tr.appendChild(actions);
      tbody.appendChild(tr);
    }
  }

  function showDetail(task) {
    selectedTask = task;
    $("detail").hidden = false;
    $("d-id").textContent = task.trace_id;
    $("d-result").textContent = task.result || "—";
    $("d-error").textContent = task.error || "—";
    $("d-approval").textContent = task.approval ? JSON.stringify(task.approval) : "—";
    $("approval-box").hidden = task.status !== "onay_bekliyor";
    $("approval-msg").textContent = "";
    loadTrace(task.trace_id);
  }

  async function loadTrace(traceId) {
    const tbody = $("trace-rows");
    tbody.replaceChildren();
    $("trace-msg").textContent = "";
    try {
      const data = await api("/v1/tasks/" + encodeURIComponent(traceId) + "/trace");
      const spans = data.spans || [];
      if (!spans.length) {
        $("trace-msg").textContent = data.available === false ? "Trace henüz yok." : "Adım yok.";
        return;
      }
      const t0 = Math.min(...spans.map((s) => Number(s.start_ns || 0)));
      for (const s of spans) {
        const tr = document.createElement("tr");
        const ms = Math.max(0, (Number(s.end_ns || 0) - Number(s.start_ns || 0)) / 1e6).toFixed(1) + " ms";
        const status = s.status || "";
        const rule = s.attributes && s.attributes.rule ? " (kural " + s.attributes.rule + ")" : "";
        const decision = s.attributes && s.attributes.decision ? " / " + s.attributes.decision + rule : "";
        for (const value of [s.name, s.kind || "", ms, status + decision]) {
          const td = document.createElement("td");
          td.textContent = String(value ?? "");
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      const total = Math.max(...spans.map((s) => Number(s.end_ns || 0))) - t0;
      $("trace-msg").textContent = spans.length + " adım · " + (total / 1e6).toFixed(1) + " ms · $" + Number(data.cost_usd || 0).toFixed(4);
    } catch (err) {
      $("trace-msg").textContent = "Trace alınamadı: " + err.message;
    }
  }

  async function decide(approve) {
    if (!selectedTask) return;
    const endpoint = approve ? "/approve" : "/deny";
    const body = approve ? { approver: state.approver } : { approver: state.approver, reason: "console" };
    try {
      await api("/v1/tasks/" + encodeURIComponent(selectedTask.trace_id) + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      $("approval-msg").textContent = approve ? "Onaylandı, devam ediyor." : "Reddedildi.";
      await refresh();
    } catch (err) {
      $("approval-msg").textContent = "Hata: " + err.message;
    }
  }

  async function refresh() {
    try {
      const data = await api("/v1/tasks?limit=50");
      state.tasks = data.tasks || [];
      render();
      setMsg(state.tasks.length + " çalışma");
      try {
        const f = await api("/v1/fleet");
        $("fleet").textContent = "aktif " + f.active + " · toplam " + f.total_tasks + " · $" + Number(f.total_cost_usd || 0).toFixed(4);
      } catch (err) { $("fleet").textContent = ""; }
    } catch (err) {
      setMsg("Hata: " + err.message);
    }
  }

  async function cancel(traceId) {
    try {
      await api("/v1/tasks/" + encodeURIComponent(traceId) + "/cancel", { method: "POST" });
      setMsg("Durdurma istendi: " + traceId);
      await refresh();
    } catch (err) {
      setMsg("Hata: " + err.message);
    }
  }

  $("conn").addEventListener("submit", (e) => {
    e.preventDefault();
    state.api = $("api").value.trim();
    state.token = $("token").value.trim();
    state.approver = $("approver").value.trim() || "console-user";
    localStorage.setItem("agentConsole.api", state.api);
    localStorage.setItem("agentConsole.approver", state.approver);
    sessionStorage.setItem("agentConsole.token", state.token);
    refresh();
  });
  $("refresh").addEventListener("click", refresh);
  $("newtask").addEventListener("submit", async (e) => {
    e.preventDefault();
    const agent = $("t-agent").value.trim(), text = $("t-input").value.trim();
    if (!agent || !text) { $("t-msg").textContent = "Agent ve istek gerekli"; return; }
    try {
      const task = await api("/v1/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_no: "ui-" + Date.now() + "-" + Math.floor(Math.random() * 1e6), agent, input: text }),
      });
      $("t-msg").textContent = "Başlatıldı: " + task.trace_id;
      $("t-input").value = "";
      await refresh();
    } catch (err) {
      $("t-msg").textContent = "Hata: " + err.message;
    }
  });
  $("approve").addEventListener("click", () => decide(true));
  $("deny").addEventListener("click", () => decide(false));

  $("api").value = state.api;
  $("approver").value = state.approver;
  if (params.get("token")) $("token").value = "";
  refresh();
  setInterval(() => {
    if (document.visibilityState === "visible" && state.tasks.length >= 0) refresh();
  }, 5000);
})();
