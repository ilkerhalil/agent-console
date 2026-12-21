/* Agent Console: read-only run list + stop button. Talks only to platform-api. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = {
    api: params.get("api") || localStorage.getItem("agentConsole.api") || "http://127.0.0.1:8401",
    token: params.get("token") || sessionStorage.getItem("agentConsole.token") || "",
    approver: localStorage.getItem("agentConsole.approver") || "console-user",
    tasks: [],
    pkg: null,
    evalResult: null,
    promotions: [],
    flows: [],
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

  function setAuthoringBusy(busy) {
    for (const id of ["e-load", "e-save", "e-propose", "e-eval", "e-publish"]) {
      $(id).disabled = busy;
    }
  }

  function authoringAgent() {
    return $("e-agent").value.trim();
  }

  function authoringUrl(suffix) {
    return "/v1/agents/" + encodeURIComponent(authoringAgent()) + suffix;
  }

  function currentSkillBody(name) {
    if (!state.pkg) return "";
    const skill = (state.pkg.skills || []).find((s) => s.name === name);
    return skill ? skill.body : "";
  }

  async function loadPackage() {
    const agent = authoringAgent();
    if (!agent) { $("e-msg").textContent = "Agent adı gerekli"; return; }
    setAuthoringBusy(true);
    try {
      const pkg = await api(authoringUrl("/package"));
      state.pkg = pkg;
      state.evalResult = null;
      $("e-prompt").value = pkg.prompt || "";
      const select = $("e-skill");
      select.replaceChildren();
      for (const skill of pkg.skills || []) {
        const option = document.createElement("option");
        option.value = skill.name;
        option.textContent = skill.name + " @" + skill.version;
        select.appendChild(option);
      }
      $("e-skill-body").value = (pkg.skills && pkg.skills[0]) ? pkg.skills[0].body : "";
      $("e-meta").textContent = pkg.agent + "@" + pkg.version + " · " + String(pkg.package_digest).slice(0, 19) + "…";
      $("e-eval-result").textContent = "";
      $("e-msg").textContent = "Paket yüklendi.";
    } catch (err) {
      $("e-msg").textContent = "Paket yüklenemedi: " + err.message;
    } finally {
      setAuthoringBusy(false);
    }
  }

  async function saveDraft() {
    if (!state.pkg) { $("e-msg").textContent = "Önce paketi yükleyin."; return; }
    setAuthoringBusy(true);
    $("e-msg").textContent = "Taslak kaydediliyor…";
    try {
      const saved = await api(authoringUrl("/draft"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: $("e-prompt").value,
          skill_name: $("e-skill").value,
          skill_content: $("e-skill-body").value,
          expected_digest: state.pkg.package_digest,
        }),
      });
      state.pkg.package_digest = saved.package_digest;
      state.pkg.evals_digest = saved.evals_digest;
      state.pkg.prompt = $("e-prompt").value;
      const selected = (state.pkg.skills || []).find((s) => s.name === $("e-skill").value);
      if (selected) selected.body = $("e-skill-body").value;
      state.evalResult = null;
      $("e-meta").textContent = state.pkg.agent + "@" + state.pkg.version + " · " + String(saved.package_digest).slice(0, 19) + "…";
      $("e-eval-result").textContent = "";
      $("e-msg").textContent = "Taslak kaydedildi: " + (saved.changed || []).join(", ") + " · eval gerekli";
    } catch (err) {
      $("e-msg").textContent = "Taslak hatası: " + err.message;
    } finally {
      setAuthoringBusy(false);
    }
  }

  async function proposeDraft() {
    if (!state.pkg) { $("e-msg").textContent = "Önce paketi yükleyin."; return; }
    const branch = $("e-branch").value.trim(), title = $("e-title").value.trim();
    if (!branch || !title) { $("e-msg").textContent = "Branch ve başlık gerekli"; return; }
    setAuthoringBusy(true);
    $("e-msg").textContent = "Commit/PR hazırlanıyor…";
    try {
      const res = await api(authoringUrl("/propose"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch, title, expected_digest: state.pkg.package_digest }),
      });
      $("e-msg").textContent = "Commit " + res.commit.slice(0, 10) + " · " + res.branch
        + (res.pr ? " · PR #" + res.pr.number + " " + res.pr.url : " · PR yok (lokal branch)");
    } catch (err) {
      $("e-msg").textContent = "Propose hatası: " + err.message;
    } finally {
      setAuthoringBusy(false);
    }
  }

  async function runEval() {
    if (!state.pkg) { $("e-msg").textContent = "Önce paketi yükleyin."; return; }
    setAuthoringBusy(true);
    $("e-msg").textContent = "Eval çalışıyor…";
    $("e-eval-result").textContent = "";
    try {
      const out = await api(authoringUrl("/eval"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      state.evalResult = out.eval_result;
      const rate = Math.round(Number(out.eval_result.success_rate || 0) * 1000) / 10;
      $("e-eval-result").textContent = "Eval: " + out.eval_result.total_cases + " vaka · başarı %"
        + rate + " · digest " + String(out.package_digest).slice(0, 19) + "…";
      $("e-msg").textContent = "Eval tamamlandı." + (rate < 100 ? " Başarı oranı %100 değil; publish reddedilebilir." : "");
    } catch (err) {
      $("e-msg").textContent = "Eval hatası: " + err.message;
    } finally {
      setAuthoringBusy(false);
    }
  }

  async function publishAgent() {
    if (!state.pkg) { $("e-msg").textContent = "Önce paketi yükleyin."; return; }
    if (!state.evalResult) { $("e-msg").textContent = "Önce Eval çalıştırın."; return; }
    if (state.evalResult.package_digest !== state.pkg.package_digest) {
      $("e-msg").textContent = "Eval kanıtı güncel paketle uyuşmuyor; tekrar Eval çalıştırın.";
      return;
    }
    setAuthoringBusy(true);
    $("e-msg").textContent = "Yayınlanıyor…";
    try {
      const res = await api(authoringUrl("/publish"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eval_result: state.evalResult, promote: true, env: "pilot",
                               requested_by: state.approver }),
      });
      if (res.approval_required || res.status === "onay_bekliyor") {
        $("e-msg").textContent = "Yayın onayı bekliyor: " + res.promotion_id
          + " · aşağıdaki Yayın Onayları bölümünden onaylayın.";
        await refreshPromotions();
        return;
      }
      $("e-msg").textContent = "Yayınlandı: " + res.agent + "@" + res.version + " · durum " + res.state
        + " · vaka " + res.eval_total_cases + " · başarı " + res.eval_success_rate;
    } catch (err) {
      $("e-msg").textContent = "Yayın hatası: " + err.message;
    } finally {
      setAuthoringBusy(false);
    }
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

  function renderPromotions() {
    const tbody = $("promotion-rows");
    tbody.replaceChildren();
    for (const p of state.promotions) {
      const tr = document.createElement("tr");
      const rate = p.eval_success_rate == null ? "—" : Math.round(Number(p.eval_success_rate) * 1000) / 10 + "%";
      for (const value of [p.agent, p.version, p.env, p.requested_by || "—", rate, p.status]) {
        const td = document.createElement("td");
        td.textContent = String(value ?? "");
        if (value === p.status) td.className = "status";
        tr.appendChild(td);
      }
      const actions = document.createElement("td");
      if (p.status === "onay_bekliyor") {
        const approve = document.createElement("button");
        approve.type = "button";
        approve.textContent = "Onayla";
        approve.addEventListener("click", () => decidePromotion(p.promotion_id, true));
        actions.appendChild(approve);
        const reject = document.createElement("button");
        reject.type = "button";
        reject.className = "danger";
        reject.textContent = "Reddet";
        reject.addEventListener("click", () => decidePromotion(p.promotion_id, false));
        actions.appendChild(reject);
      }
      tr.appendChild(actions);
      tbody.appendChild(tr);
    }
  }

  async function refreshPromotions() {
    try {
      const data = await api("/v1/promotions?limit=50");
      state.promotions = data.promotions || [];
      renderPromotions();
    } catch (err) {
      $("promotion-msg").textContent = "Yayın onayları alınamadı: " + err.message;
    }
  }

  async function decidePromotion(promotionId, approve) {
    const endpoint = approve ? "/approve" : "/reject";
    const body = approve ? { approver: state.approver } : { approver: state.approver, reason: "console" };
    $("promotion-msg").textContent = approve ? "Onaylanıyor…" : "Reddediliyor…";
    try {
      const res = await api("/v1/promotions/" + encodeURIComponent(promotionId) + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      $("promotion-msg").textContent = approve
        ? "Yayınlandı: " + res.agent + "@" + res.version + " · " + res.state
        : "Reddedildi: " + res.promotion_id;
      await refreshPromotions();
    } catch (err) {
      $("promotion-msg").textContent = "Hata: " + err.message;
      await refreshPromotions();
    }
  }

  function showDetail(task) {
    selectedTask = task;
    $("detail").hidden = false;
    $("d-id").textContent = task.trace_id;
    $("d-result").textContent = task.result || "—";
    $("d-error").textContent = task.error || "—";
    $("d-approval").textContent = task.approval ? JSON.stringify(task.approval) : "—";
    $("d-flow").textContent = (task.flow_name
      ? task.flow_name + " · " + (task.flow_steps || []).map((s) => s.id + ":" + s.status).join(" → ")
      : "—");
    $("approval-box").hidden = task.status !== "onay_bekliyor";
    $("approval-msg").textContent = "";
    loadTrace(task.trace_id);
  }

  async function loadFlows() {
    try {
      const data = await api("/v1/flows");
      state.flows = data.flows || [];
      const select = $("f-name");
      const previous = select.value;
      select.replaceChildren();
      for (const flow of state.flows) {
        const option = document.createElement("option");
        option.value = flow.name;
        const taskCount = flow.steps.reduce((n, s) => n + (s.parallel ? s.parallel.length : 1), 0);
        option.textContent = flow.name + " (" + taskCount + " adım)";
        select.appendChild(option);
      }
      if (previous && state.flows.some((f) => f.name === previous)) select.value = previous;
    } catch (err) {
      $("f-msg").textContent = "Akışlar alınamadı: " + err.message;
    }
  }

  async function loadTrace(traceId) {
    const tbody = $("trace-rows");
    tbody.replaceChildren();
    $("trace-msg").textContent = "";
    try {
      const data = await api("/v1/tasks/" + encodeURIComponent(traceId) + "/trace");
      const spans = data.spans || [];
      const children = data.children || [];
      if (!spans.length && !children.length) {
        $("trace-msg").textContent = data.available === false ? "Trace henüz yok." : "Adım yok.";
        return;
      }
      if (spans.length) {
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
      } else {
        $("trace-msg").textContent = children.length + " alt adım";
      }
      for (const child of children) {
        const head = document.createElement("tr");
        const headCell = document.createElement("td");
        headCell.colSpan = 4;
        headCell.textContent = "↳ adım " + child.agent + " · " + child.status + (child.flow_name ? " · " + child.flow_name : "");
        head.appendChild(headCell);
        tbody.appendChild(head);
        for (const s of child.spans || []) {
          const tr = document.createElement("tr");
          const ms = Math.max(0, (Number(s.end_ns || 0) - Number(s.start_ns || 0)) / 1e6).toFixed(1) + " ms";
          for (const value of [s.name, s.kind || "", ms, s.status || ""]) {
            const td = document.createElement("td");
            td.textContent = String(value ?? "");
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
      }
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
      await refreshPromotions();
      try {
        const f = await api("/v1/fleet");
        $("fleet").textContent = "aktif " + f.active + " · toplam " + f.total_tasks + " · $" + Number(f.total_cost_usd || 0).toFixed(4);
      } catch (err) { $("fleet").textContent = ""; }
      try {
        const q = await api("/v1/queue");
        $("queue").textContent = "kuyruk " + q.queued + " · çalışan " + q.active + "/" + q.concurrency;
      } catch (err) { $("queue").textContent = ""; }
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
    const session = $("t-session").value.trim();
    if (!agent || !text) { $("t-msg").textContent = "Agent ve istek gerekli"; return; }
    try {
      const task = await api("/v1/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_no: "ui-" + Date.now() + "-" + Math.floor(Math.random() * 1e6), agent, input: text,
          ...(session ? { session_id: session } : {}) }),
      });
      $("t-msg").textContent = "Başlatıldı: " + task.trace_id;
      $("t-input").value = "";
      await refresh();
    } catch (err) {
      $("t-msg").textContent = "Hata: " + err.message;
    }
  });
  $("newflow").addEventListener("submit", async (e) => {
    e.preventDefault();
    const flow = $("f-name").value, text = $("f-input").value.trim();
    const session = $("f-session").value.trim();
    if (!flow || !text) { $("f-msg").textContent = "Akış ve istek gerekli"; return; }
    try {
      const task = await api("/v1/flows/" + encodeURIComponent(flow) + "/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_no: "ui-flow-" + Date.now() + "-" + Math.floor(Math.random() * 1e6), input: text,
          ...(session ? { session_id: session } : {}) }),
      });
      $("f-msg").textContent = "Akış başlatıldı: " + task.trace_id;
      $("f-input").value = "";
      await refresh();
    } catch (err) {
      $("f-msg").textContent = "Hata: " + err.message;
    }
  });
  $("approve").addEventListener("click", () => decide(true));
  $("deny").addEventListener("click", () => decide(false));
  $("e-load").addEventListener("click", loadPackage);
  $("e-save").addEventListener("click", saveDraft);
  $("e-propose").addEventListener("click", proposeDraft);
  $("e-eval").addEventListener("click", runEval);
  $("e-publish").addEventListener("click", publishAgent);
  $("e-skill").addEventListener("change", () => {
    $("e-skill-body").value = currentSkillBody($("e-skill").value);
  });

  $("api").value = state.api;
  $("approver").value = state.approver;
  if (params.get("token")) $("token").value = "";
  refresh();
  refreshPromotions();
  loadPackage();
  loadFlows();
  setInterval(() => {
    if (document.visibilityState === "visible" && state.tasks.length >= 0) refresh();
  }, 5000);
})();
