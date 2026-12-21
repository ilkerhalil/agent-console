/* Agent Console: read-only run list + stop button. Talks only to platform-api. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = {
    api: params.get("api") || localStorage.getItem("agentConsole.api") || "http://127.0.0.1:8401",
    token: params.get("token") || sessionStorage.getItem("agentConsole.token") || "",
    tasks: [],
  };
  const TERMINAL = new Set(["tamamlandi", "basarisiz", "durduruldu", "iptal_edildi", "onay_bekliyor"]);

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
    $("detail").hidden = false;
    $("d-id").textContent = task.trace_id;
    $("d-result").textContent = task.result || "—";
    $("d-error").textContent = task.error || "—";
    $("d-approval").textContent = task.approval ? JSON.stringify(task.approval) : "—";
  }

  async function refresh() {
    try {
      const data = await api("/v1/tasks?limit=50");
      state.tasks = data.tasks || [];
      render();
      setMsg(state.tasks.length + " çalışma");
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
    localStorage.setItem("agentConsole.api", state.api);
    sessionStorage.setItem("agentConsole.token", state.token);
    refresh();
  });
  $("refresh").addEventListener("click", refresh);

  $("api").value = state.api;
  if (params.get("token")) $("token").value = "";
  refresh();
  setInterval(() => {
    if (document.visibilityState === "visible" && state.tasks.length >= 0) refresh();
  }, 5000);
})();
