const state = {
  currentUser: null,
  userData: null,
  currentMonth: monthKeyFromDate(),
  currentView: "dashboard",
  filterText: "",
  filterCategory: "",
  reportRows: [],
  reportContext: null
};

const screens = {
  auth: document.getElementById("auth-screen"),
  app: document.getElementById("app")
};

function ensureMonthData(userData, monthKey) {
  if (!userData.months[monthKey]) {
    userData.months[monthKey] = { fixed: [], variable: [], income: [], installments: [] };
    replicateRecurring(userData, monthKey);
  }
  return userData.months[monthKey];
}

function replicateRecurring(userData, monthKey) {
  const prev = userData.months[addMonths(monthKey, -1)];
  if (!prev) return;
  ["fixed"].forEach((type) => {
    (prev[type] || []).filter((entry) => entry.recurring).forEach((entry) => {
      const current = userData.months[monthKey][type];
      if (current.some((e) => e.recurringSourceId === entry.id)) return;
      current.push({ ...entry, id: crypto.randomUUID(), recurringSourceId: entry.id, status: "pending" });
    });
  });
}

function getCurrentMonthData() {
  return ensureMonthData(state.userData, state.currentMonth);
}

function normalizeRole(role) {
  return String(role || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

function canEdit() {
  const role = normalizeRole(state.currentUser?.role);
  if (!role) return true;
  const readOnlyRoles = ["cliente", "viewer", "readonly", "read-only"];
  return !readOnlyRoles.includes(role);
}

function switchView(view) {
  state.currentView = view;
  document.querySelectorAll(".view-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== `view-${view}`);
    panel.classList.toggle("active", panel.id === `view-${view}`);
  });
  document.querySelectorAll(".side-nav .nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
}

function mountApp() {
  const session = getSession();
  if (!session) return;
  const user = getUserById(session);
  if (!user) return;

  state.currentUser = user;
  state.userData = getOrCreateUserData(user.id);
  screens.auth.classList.add("hidden");
  screens.app.classList.remove("hidden");
  document.getElementById("welcome").textContent = `Usuário: ${user.username} • Perfil: ${user.role}`;
  switchView("dashboard");
  render();
}

function render() {
  const monthData = getCurrentMonthData();
  const totals = calculateMonthTotals(monthData);

  document.getElementById("current-month-label").textContent = getMonthLabel(state.currentMonth);
  renderKpis(totals);
  renderSummary(totals);
  renderGoal(totals);
  renderTable();
  renderCategoriesFilter();
  renderAlerts();
  drawBalanceChart(document.getElementById("balance-chart"), totals);
  drawTrendChart(document.getElementById("trend-chart"), projectedBalance(state.userData, state.currentMonth, 6));
  drawMonthlyPieChart(document.getElementById("monthly-pie-chart"), totals);
}


function renderKpis(totals) {
  const cards = [
    ["Receitas", toCurrency(totals.income), "positive"],
    ["Fixas", toCurrency(totals.fixed), ""],
    ["Variáveis", toCurrency(totals.variable), ""],
    ["Parcelamentos", toCurrency(totals.installments || 0), ""],
    ["Saldo", toCurrency(totals.balance), totals.balance >= 0 ? "positive" : "negative"]
  ];
  document.getElementById("kpis").innerHTML = cards.map(([title, value, css]) =>
    `<div class="kpi"><p>${title}</p><strong class="${css}">${value}</strong></div>`).join("");
}

function renderSummary(totals) {
  const text = totals.balance >= 0 ? "superávit" : "déficit";
  document.getElementById("summary").innerHTML = `
    <p>Total de receitas: <strong>${toCurrency(totals.income)}</strong></p>
    <p>Total de despesas: <strong>${toCurrency(totals.expenses)}</strong></p>
    <p>Resultado: <strong class="${totals.balance >= 0 ? "positive" : "negative"}">${toCurrency(totals.balance)}</strong> (${text})</p>
  `;
}

function renderGoal(totals) {
  const goal = Number(state.userData.settings.goal || 0);
  document.getElementById("goal-value").value = goal || "";
  document.getElementById("goal-status").textContent = goal
    ? `${totals.balance >= goal ? "✅ Meta atingida" : "⚠️ Meta não atingida"}: ${toCurrency(goal)}`
    : "Defina uma meta mensal para acompanhar seu objetivo.";
}



function filteredEntries(entries) {
  return entries.filter((entry) => {
    const fullText = `${entry.description} ${entry.note || ""} ${(entry.tags || []).join(" ")}`.toLowerCase();
    const textMatch = state.filterText ? fullText.includes(state.filterText.toLowerCase()) : true;
    const categoryMatch = state.filterCategory ? entry.category === state.filterCategory : true;
    return textMatch && categoryMatch;
  });
}

function renderTable() {
  document.getElementById("section-title").textContent = "Lançamentos";

  const body = document.getElementById("entries-body");
  const entries = filteredEntries(listMonthEntries());
  if (!entries.length) {
    body.innerHTML = `<tr><td colspan="12">Nenhum registro para este mês.</td></tr>`;
    return;
  }

  body.innerHTML = entries.map((entry) => `
    <tr>
      <td>${entry.typeLabel}</td>
      <td>${entry.description}</td>
      <td>${toCurrency(Number(entry.amount))}</td>
      <td>${entry.category}</td>
      <td>${entry.date}</td>
      <td>${entry.installments?.current ? `${entry.installments.current}/${entry.installments.count}` : "-"}</td>
      <td class="status-${entry.status}">${entry.status === "paid" ? "Pago" : "Pendente"}</td>
      <td>${entry.recurring ? "Sim" : "Não"}</td>
      <td>${entry.account || "-"}</td>
      <td>${(entry.tags || []).join(", ")}</td>
      <td>${entry.note || "-"}</td>
      <td>
        <div class="actions">
          <button class="ghost" onclick="openEdit('${entry.id}')" ${canEdit() ? "" : "disabled"}>Editar</button>
          <button class="ghost" onclick="togglePaid('${entry.id}')" ${canEdit() ? "" : "disabled"}>Status</button>
          <button class="ghost" onclick="removeEntry('${entry.id}')" ${canEdit() ? "" : "disabled"}>Remover</button>
        </div>
     </td>
    </tr>
  `).join("");
}

function listMonthEntries() {
  const monthData = getCurrentMonthData();
  const labels = {
    fixed: "Despesa fixa",
    variable: "Despesa variável",
    income: "Receita",
    installments: "Parcelamento"
  };
  return ["fixed", "variable", "income", "installments"].flatMap((type) =>
    (monthData[type] || []).map((entry) => ({ ...entry, type, typeLabel: labels[type] })));
}

function findEntryById(id) {
  const monthData = getCurrentMonthData();
  for (const type of ["fixed", "variable", "income", "installments"]) {
    const list = monthData[type] || [];
    const index = list.findIndex((entry) => entry.id === id);
    if (index >= 0) return { type, index, entry: list[index] };
  }
  return null;
}

function renderCategoriesFilter() {
  const monthData = getCurrentMonthData();
  const all = ["fixed", "variable", "income", "installments"].flatMap((type) => monthData[type] || []);
  const select = document.getElementById("filter-category");
  select.innerHTML = '<option value="">Todas categorias</option>' +
    collectCategories(all).map((c) => `<option ${state.filterCategory === c ? "selected" : ""}>${c}</option>`).join("");
}

function renderAlerts() {
  const pending = getCurrentMonthData().fixed.filter((e) => e.status === "pending").filter((e) => {
    const diff = Math.ceil((new Date(e.date) - new Date()) / (1000 * 60 * 60 * 24));
    return diff >= 0 && diff <= 7;
  });
  document.getElementById("alerts-list").innerHTML = pending.length
    ? pending.map((item) => `<li>${item.description} vence em ${item.date} (${toCurrency(Number(item.amount))})</li>`).join("")
    : "<li>Nenhuma conta próxima do vencimento.</li>";
}

function persist() {
  saveUserData(state.currentUser.id, state.userData);
}

function openDialog(entry) {
  if (!canEdit()) return;
  document.getElementById("dialog-title").textContent = entry ? "Editar registro" : "Novo registro";
  document.getElementById("entry-id").value = entry?.id || "";
  document.getElementById("entry-type").value = entry?.type || "fixed";
  document.getElementById("entry-description").value = entry?.description || "";
  document.getElementById("entry-amount").value = entry?.amount || "";
  document.getElementById("entry-category").value = entry?.category || "";
  document.getElementById("entry-date").value = entry?.date || `${state.currentMonth}-01`;
  document.getElementById("entry-status").value = entry?.status || "pending";
  document.getElementById("entry-recurring").checked = entry?.recurring || false;
  document.getElementById("entry-account").value = entry?.account || "Carteira";
  document.getElementById("entry-tags").value = (entry?.tags || []).join(", ");
  document.getElementById("entry-note").value = entry?.note || "";
  document.getElementById("entry-installments-count").value = entry?.installments?.count || 1;
  handleTypeChange();
  document.getElementById("entry-dialog").showModal();
}

function openEdit(id) {
  const found = findEntryById(id);
  if (!found) return;
  openDialog({ ...found.entry, type: found.type });
}
window.openEdit = openEdit;

function togglePaid(id) {
  if (!canEdit()) return;
  const found = findEntryById(id);
  if (!found) return;
  found.entry.status = found.entry.status === "paid" ? "pending" : "paid";
  persist();
  render();
}
window.togglePaid = togglePaid;

function removeEntry(id) {
  if (!canEdit()) return;
  const found = findEntryById(id);
  if (!found) return;
  getCurrentMonthData()[found.type] = getCurrentMonthData()[found.type].filter((e) => e.id !== id);
  persist();
  render();
}
window.removeEntry = removeEntry;

function parseInstallmentsCount() {
  const parsed = Number(document.getElementById("entry-installments-count").value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    alert("Informe uma quantidade válida de parcelas (número inteiro maior que zero).");
    return null;
  }
  return parsed;
}

function buildInstallmentDate(startMonth, dayOfMonth, offset) {
  const monthKey = addMonths(startMonth, offset);
  const [year, month] = monthKey.split("-").map(Number);
  const safeDay = Math.min(dayOfMonth, new Date(year, month, 0).getDate());
  return `${monthKey}-${String(safeDay).padStart(2, "0")}`;
}

function createInstallments(payload, count) {
  const baseMonth = state.currentMonth;
  const selectedDayText = payload.date.split("-")[2] || "01";
  const dayOfMonth = Number(selectedDayText) || 1;
  const installmentValue = payload.amount;
  const contractTotal = installmentValue * count;

  const groupId = crypto.randomUUID();

  for (let index = 0; index < count; index += 1) {
    const monthKey = addMonths(baseMonth, index);
    const monthData = ensureMonthData(state.userData, monthKey);

    monthData.installments.push({
      ...payload,
      id: crypto.randomUUID(),
      date: buildInstallmentDate(baseMonth, dayOfMonth, index),
      amount: installmentValue,
      recurring: false,
      installments: {
        total: contractTotal,
        count,
        installmentValue,
        current: index + 1,
        groupId
      }
    });
  }
}

function handleTypeChange() {
  const type = document.getElementById("entry-type").value;
  const recurringField = document.getElementById("entry-recurring");
  const recurringWrapper = recurringField.closest(".checkbox");
  const installmentsField = document.getElementById("installments-field");
  const isInstallments = type === "installments";
  const isFixed = type === "fixed";

  installmentsField.classList.toggle("hidden", !isInstallments);
  recurringWrapper.classList.toggle("hidden", isInstallments);
  if (isInstallments) recurringField.checked = false;
  if (isFixed && !document.getElementById("entry-id").value) recurringField.checked = true;
}

function saveEntry(event) {
  event.preventDefault();
  if (!canEdit()) return;
  const entryType = document.getElementById("entry-type").value;

  const payload = {
    id: document.getElementById("entry-id").value || crypto.randomUUID(),
    description: document.getElementById("entry-description").value,
    amount: Number(document.getElementById("entry-amount").value),
    category: document.getElementById("entry-category").value,
    date: document.getElementById("entry-date").value,
    status: document.getElementById("entry-status").value,
    recurring: document.getElementById("entry-recurring").checked,
    account: document.getElementById("entry-account").value,
    tags: document.getElementById("entry-tags").value.split(",").map((tag) => tag.trim()).filter(Boolean),
    note: document.getElementById("entry-note").value
  };

  const existing = findEntryById(payload.id);
  if (entryType === "installments") {
    const target = getCurrentMonthData().installments;
    const idx = target.findIndex((e) => e.id === payload.id);
    if (idx >= 0) {
      target[idx] = { ...target[idx], ...payload, recurring: false };
    } else {
      const count = parseInstallmentsCount();
      if (!count) return;
      createInstallments(payload, count);
    }
    persist();
    document.getElementById("entry-dialog").close();
    render();
    return;
  }

  if (entryType === "fixed" && !existing) {
    payload.recurring = true;
  }

  if (existing) {
    getCurrentMonthData()[existing.type].splice(existing.index, 1);
  }
  getCurrentMonthData()[entryType].push({ ...payload, recurring: entryType === "fixed" ? payload.recurring : false });

  persist();
  document.getElementById("entry-dialog").close();
  render();
}

function iterateMonths(start, end) {
  const out = [];
  let cursor = start;
  while (cursor <= end) {
    out.push(cursor);
    cursor = addMonths(cursor, 1);
  }
  return out;
}

function renderReportTable(rows) {
  const body = document.getElementById("report-body");
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="4">Sem dados no período.</td></tr>';
    return;
  }
  body.innerHTML = rows.map((r) => `
    <tr>
      <td>${r.month}</td>
      <td>${toCurrency(r.receitas)}</td>
      <td>${toCurrency(r.despesas)}</td>
      <td class="${r.saldo >= 0 ? "positive" : "negative"}">${toCurrency(r.saldo)}</td>
    </tr>
  `).join("");
}

function collectReportEntries(months) {
  const types = {
    fixed: "Despesa fixa",
    variable: "Despesa variável",
    income: "Receita",
    installments: "Parcelamento"
  };

  return months.flatMap((month) => {
    const monthData = ensureMonthData(state.userData, month);
    return Object.keys(types).flatMap((type) => (monthData[type] || []).map((entry) => ({
      month,
      type: types[type],
      description: entry.description,
      category: entry.category,
      amount: Number(entry.amount || 0),
      status: entry.status === "paid" ? "Pago" : "Pendente",
      account: entry.account || "-",
      date: entry.date,
      tags: (entry.tags || []).join(" | "),
      note: entry.note || ""
    })));
  });
}

function categoryRanking(entries) {
  const sums = {};
  entries.forEach((entry) => {
    if (entry.type === "Receita") return;
    const key = entry.category || "Sem categoria";
    sums[key] = (sums[key] || 0) + entry.amount;
  });
  return Object.entries(sums)
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
}

function generateReport(event) {
  event.preventDefault();
  const start = document.getElementById("report-start").value;
  const end = document.getElementById("report-end").value;
  if (!start || !end || start > end) {
    alert("Informe um período válido.");
    return;
  }

  const months = iterateMonths(start, end);
  const rows = months.map((month) => {
    const totals = calculateMonthTotals(ensureMonthData(state.userData, month));
    return { month, receitas: totals.income, despesas: totals.expenses, saldo: totals.balance };
  });
  state.reportRows = rows;

  const total = rows.reduce((acc, row) => {
    acc.receitas += row.receitas;
    acc.despesas += row.despesas;
    acc.saldo += row.saldo;
    return acc;
  }, { receitas: 0, despesas: 0, saldo: 0 });

  const entries = collectReportEntries(months);
  const topCategories = categoryRanking(entries);
  state.reportContext = { start, end, months, rows, total, entries, topCategories, generatedAt: new Date().toISOString() };

  renderReportTable(rows);
  document.getElementById("report-output").textContent =
    `Período: ${start} até ${end}
` +
    `Meses analisados: ${rows.length}
` +
    `Lançamentos detalhados: ${entries.length}
` +
    `Receitas: ${toCurrency(total.receitas)}
` +
    `Despesas: ${toCurrency(total.despesas)}
` +
    `Saldo final: ${toCurrency(total.saldo)}`;
  persist();
}

function csvEscape(value) {
  const text = String(value ?? "");
  if ([",", "\n", "\""].some((token) => text.includes(token))) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function exportCsv() {
  if (!state.reportContext) {
    alert("Crie um relatório antes de exportar.");
    return;
  }

  const { start, end, rows, total, entries, topCategories, generatedAt } = state.reportContext;
  const lines = [
    "RELATÓRIO FINANCEIRO",
    `Gerado em,${new Date(generatedAt).toLocaleString("pt-BR")}`,
    `Período,${start} até ${end}`,
    `Usuário,${state.currentUser.username}`,
    "",
    "RESUMO EXECUTIVO",
    "Mês,Receitas,Despesas,Saldo",
    ...rows.map((r) => [r.month, r.receitas, r.despesas, r.saldo].map(csvEscape).join(",")),
    "",
    `Total de Receitas,${total.receitas}`,
    `Total de Despesas,${total.despesas}`,
    `Saldo Consolidado,${total.saldo}`,
    "",
    "TOP 5 CATEGORIAS (DESPESAS)",
    "Categoria,Total",
    ...(topCategories.length ? topCategories.map((item) => [item.category, item.total].map(csvEscape).join(",")) : ["Sem dados,0"]),
    "",
    "LANCAMENTOS DETALHADOS",
    "Mês,Tipo,Descrição,Categoria,Valor,Status,Conta,Data,Tags,Observação",
    ...entries.map((entry) => [
      entry.month,
      entry.type,
      entry.description,
      entry.category,
      entry.amount,
      entry.status,
      entry.account,
      entry.date,
      entry.tags,
      entry.note
    ].map(csvEscape).join(","))
  ];

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" }));
  link.download = `relatorio-profissional-${start}-ate-${end}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function htmlEscape(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function exportPdf() {
  if (!state.reportContext) {
    alert("Crie um relatório antes de exportar.");
    return;
  }

  const { start, end, rows, total, entries, topCategories, generatedAt } = state.reportContext;
  const reportWindow = window.open("", "_blank", "width=1200,height=800");
  if (!reportWindow) {
    alert("Não foi possível abrir a janela de impressão. Verifique se o navegador bloqueou pop-up.");
    return;
  }

  const summaryRows = rows.map((row) => `
    <tr>
      <td>${htmlEscape(row.month)}</td>
      <td>${toCurrency(row.receitas)}</td>
      <td>${toCurrency(row.despesas)}</td>
      <td>${toCurrency(row.saldo)}</td>
    </tr>`).join("");

  const categoryRows = (topCategories.length ? topCategories : [{ category: "Sem dados", total: 0 }]).map((item) => `
    <tr><td>${htmlEscape(item.category)}</td><td>${toCurrency(item.total)}</td></tr>`).join("");

  const detailedRows = entries.map((entry) => `
    <tr>
      <td>${htmlEscape(entry.month)}</td>
      <td>${htmlEscape(entry.type)}</td>
      <td>${htmlEscape(entry.description)}</td>
      <td>${htmlEscape(entry.category)}</td>
      <td>${toCurrency(entry.amount)}</td>
      <td>${htmlEscape(entry.status)}</td>
      <td>${htmlEscape(entry.account)}</td>
      <td>${htmlEscape(entry.date)}</td>
    </tr>`).join("");

  reportWindow.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório Financeiro</title>
  <style>
    body { font-family: Inter, Arial, sans-serif; margin: 24px; color: #0f172a; }
    .header { border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }
    h1 { margin: 0; color: #1d4ed8; }
    .meta { color: #334155; font-size: 14px; margin-top: 6px; }
    .kpis { display: grid; grid-template-columns: repeat(3, minmax(160px, 1fr)); gap: 10px; margin: 16px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .kpi strong { display: block; font-size: 16px; color: #0f172a; }
    h2 { margin-top: 24px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #e2e8f0; }
    .small { font-size: 11px; color: #475569; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <h1>Relatório Financeiro</h1>
    <div class="meta">Período: ${htmlEscape(start)} até ${htmlEscape(end)} • Usuário: ${htmlEscape(state.currentUser.username)} • Gerado em: ${new Date(generatedAt).toLocaleString("pt-BR")}</div>
  </div>

  <div class="kpis">
    <div class="kpi"><span>Receitas totais</span><strong>${toCurrency(total.receitas)}</strong></div>
    <div class="kpi"><span>Despesas totais</span><strong>${toCurrency(total.despesas)}</strong></div>
    <div class="kpi"><span>Saldo consolidado</span><strong>${toCurrency(total.saldo)}</strong></div>
  </div>

  <h2>Resumo mensal</h2>
  <table>
    <thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Saldo</th></tr></thead>
    <tbody>${summaryRows}</tbody>
  </table>

  <h2>Despesas com maior frequencia</h2>
  <table>
    <thead><tr><th>Categoria</th><th>Total</th></tr></thead>
    <tbody>${categoryRows}</tbody>
  </table>

  <h2>Lançamentos detalhados</h2>
  <table>
    <thead><tr><th>Mês</th><th>Tipo</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Status</th><th>Conta</th><th>Data</th></tr></thead>
    <tbody>${detailedRows || '<tr><td colspan="8">Sem lançamentos no período.</td></tr>'}</tbody>
  </table>

  <p class="small">Documento único gerado automaticamente pelo Relatório Financeiro Pro.</p>
</body>
</html>`);
  reportWindow.document.close();
  reportWindow.focus();
  reportWindow.print();
}

function bindEvents() {
  document.getElementById("auth-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const username = document.getElementById("auth-user").value.trim();
    const password = document.getElementById("auth-password").value;
    const user = authenticate(username, password);
    if (!user) {
      document.getElementById("auth-error").textContent = "Credenciais inválidas. Verifique usuário e senha.";
      return;
    }
    document.getElementById("auth-error").textContent = "";
    setSession(user.id);
    mountApp();
  });

  document.querySelector(".side-nav").addEventListener("click", (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const view = event.target.dataset.view;
    if (!view) return;
    switchView(view);
    render();
  });

  document.getElementById("logout-btn").addEventListener("click", () => { logout(); location.reload(); });
  document.getElementById("prev-month").addEventListener("click", () => { state.currentMonth = addMonths(state.currentMonth, -1); render(); });
  document.getElementById("next-month").addEventListener("click", () => { state.currentMonth = addMonths(state.currentMonth, 1); render(); });

  const tabsContainer = document.getElementById("tabs");
  if (tabsContainer) {
    tabsContainer.addEventListener("click", (event) => {
      if (!(event.target instanceof HTMLButtonElement)) return;
      const selected = event.target.dataset.tab;
      if (!selected) return;
      state.currentTab = selected;
      [...document.querySelectorAll("#tabs button")].forEach((button) => button.classList.toggle("active", button.dataset.tab === selected));
      render();
    });
  }

  document.getElementById("add-entry-btn").addEventListener("click", () => {
    if (!canEdit()) {
      alert("Seu perfil está em modo somente leitura e não pode adicionar registros.");
      return;
    }
    openDialog(null);
  });
  document.getElementById("cancel-entry").addEventListener("click", () => document.getElementById("entry-dialog").close());
  document.getElementById("entry-type").addEventListener("change", handleTypeChange);
  document.getElementById("entry-form").addEventListener("submit", saveEntry);

  document.getElementById("goal-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!canEdit()) return;
    state.userData.settings.goal = Number(document.getElementById("goal-value").value || 0);
    persist();
    render();
  });

  document.getElementById("password-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const feedback = document.getElementById("password-feedback");
    const currentPassword = document.getElementById("current-password").value;
    const newPassword = document.getElementById("new-password").value;
    const confirmPassword = document.getElementById("confirm-password").value;

    if (newPassword.length < 4) {
      feedback.textContent = "A nova senha deve ter pelo menos 4 caracteres.";
      feedback.className = "feedback-text error";
      return;
    }
    if (newPassword !== confirmPassword) {
      feedback.textContent = "A confirmação da nova senha não confere.";
      feedback.className = "feedback-text error";
      return;
    }

    try {
      updatePassword(state.currentUser.id, currentPassword, newPassword);
      state.currentUser = getUserById(state.currentUser.id);
      feedback.textContent = "Senha alterada com sucesso.";
      feedback.className = "feedback-text ok";
      document.getElementById("password-form").reset();
    } catch (error) {
      feedback.textContent = error.message || "Não foi possível alterar a senha.";
      feedback.className = "feedback-text error";
    }
  });

  document.getElementById("filter-form").addEventListener("submit", (event) => {
    event.preventDefault();
    state.filterText = document.getElementById("filter-text").value;
    state.filterCategory = document.getElementById("filter-category").value;
    renderTable();
  });

  document.getElementById("report-form").addEventListener("submit", generateReport);
  document.getElementById("quick-report-btn").addEventListener("click", () => {
    document.getElementById("report-start").value = state.currentMonth;
    document.getElementById("report-end").value = state.currentMonth;
    generateReport(new Event("submit"));
  });
  document.getElementById("export-csv-btn").addEventListener("click", exportCsv);
  document.getElementById("export-pdf-btn").addEventListener("click", exportPdf);

  document.getElementById("backup-btn").addEventListener("click", downloadBackup);
  document.getElementById("restore-btn").addEventListener("click", () => document.getElementById("restore-input").click());
  document.getElementById("restore-input").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      await restoreBackup(file);
      alert("Backup restaurado com sucesso.");
      location.reload();
    } catch (error) {
      alert(error.message || "Falha ao restaurar backup.");
    }
  });
}

bindEvents();
mountApp();
