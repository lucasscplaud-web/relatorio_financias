function toCurrency(value) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function sum(entries) {
  return entries.reduce((acc, e) => acc + Number(e.amount || 0), 0);
}

function calculateMonthTotals(monthData) {
  const fixed = sum(monthData.fixed || []);
  const variable = sum(monthData.variable || []);
  const installments = sum(monthData.installments || []);
  const income = sum(monthData.income || []);
  return {
    fixed,
    variable,
    installments,
    income,
    expenses: fixed + variable + installments,
    balance: income - (fixed + variable + installments)
  };
}

function monthKeyFromDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getMonthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

function addMonths(monthKey, delta) {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return monthKeyFromDate(d);
}

function projectedBalance(userData, startMonth, monthsAhead = 6) {
  let output = [];
  let cursor = startMonth;
  for (let i = 0; i < monthsAhead; i += 1) {
    const monthData = ensureMonthData(userData, cursor);
    const totals = calculateMonthTotals(monthData);
    output.push({ month: cursor, balance: totals.balance });
    cursor = addMonths(cursor, 1);
  }
  return output;
}

function collectCategories(entries) {
  return [...new Set(entries.map((entry) => entry.category).filter(Boolean))].sort();
}

function calculateInstallmentValue(total, count) {
  if (!count || count <= 0) return Number(total) || 0;
  return Number(total) / count;
}