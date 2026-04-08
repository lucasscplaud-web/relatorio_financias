function fitCanvas(canvas, height = 260) {
  const ratio = window.devicePixelRatio || 1;
  const cssWidth = Math.max(280, Math.floor(canvas.clientWidth || canvas.width));
  canvas.width = Math.floor(cssWidth * ratio);
  canvas.height = Math.floor(height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width: cssWidth, height };
}

function clearCanvas(ctx, width, height) {
  ctx.clearRect(0, 0, width, height);
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#f4f8ff");
  gradient.addColorStop(1, "#eef4ff");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function drawBalanceChart(canvas, totals) {
  const { ctx, width, height } = fitCanvas(canvas, 260);
  clearCanvas(ctx, width, height);
    const bars = [
    { label: "Receitas", value: totals.income, color: "#2f8f46" },
    { label: "Fixas", value: totals.fixed, color: "#1f5abf" },
    { label: "Variáveis", value: totals.variable, color: "#d97706" },
    { label: "Parcelas", value: totals.installments || 0, color: "#7c3aed" }
  ];
  const max = Math.max(...bars.map((b) => b.value), 1);
  const barWidth = Math.max(52, Math.min(96, width / 7));
  bars.forEach((bar, i) => {
    const spacing = (width - 80) / Math.max(bars.length, 1);
    const x = 40 + i * spacing;
    const h = (bar.value / max) * 150;
    const y = height - 60 - h;
    ctx.fillStyle = bar.color;
    ctx.fillRect(x, y, barWidth, h);
    ctx.fillStyle = "#2b3140";
    ctx.fillText(bar.label, x, height - 20);
    ctx.fillText(toCurrency(bar.value), x, y - 8);
  });
}

function drawTrendChart(canvas, projection) {
  const { ctx, width, height } = fitCanvas(canvas, 260);
  clearCanvas(ctx, width, height);
  ctx.strokeStyle = "#2f6fed";
  ctx.lineWidth = 2;
  const maxAbs = Math.max(...projection.map((p) => Math.abs(p.balance)), 1);
  const baseline = height / 2;
  ctx.beginPath();
  projection.forEach((point, i) => {
    const x = 40 + i * ((width - 80) / Math.max(projection.length - 1, 1));
    const y = baseline - (point.balance / maxAbs) * 90;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);

    ctx.fillStyle = point.balance >= 0 ? "#238a56" : "#c63838";
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#2b3140";
    ctx.fillText(point.month, x - 22, height - 20);
  });
  ctx.stroke();
  ctx.strokeStyle = "#b5bed6";
  ctx.beginPath();
  ctx.moveTo(20, baseline);
  ctx.lineTo(width - 20, baseline);
  ctx.stroke();
}

function drawMonthlyPieChart(canvas, totals) {
  const { ctx, width, height } = fitCanvas(canvas, 260);
  ctx.clearRect(0, 0, width, height);

  const parts = [
    { label: "Receitas", value: Math.max(totals.income, 0), color: "#2dd1ff" },
    { label: "Fixas", value: Math.max(totals.fixed, 0), color: "#6e7bff" },
    { label: "Variáveis", value: Math.max(totals.variable, 0), color: "#ff6fcf" },
    { label: "Parcelamentos", value: Math.max(totals.installments || 0, 0), color: "#a78bfa" }
  ];
  const total = parts.reduce((acc, item) => acc + item.value, 0);

  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.34;

  ctx.save();
  ctx.shadowBlur = 26;
  ctx.shadowColor = "rgba(46, 176, 255, 0.35)";

  if (!total) {
    ctx.fillStyle = "rgba(130, 158, 204, 0.2)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  } else {
    let angle = -Math.PI / 2;
    parts.forEach((item) => {
      const sweep = (item.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle, angle + sweep);
      ctx.closePath();
      ctx.fillStyle = item.color;
      ctx.fill();
      angle += sweep;
    });
  }

  ctx.restore();
  ctx.fillStyle = "#0f1d3b";
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.52, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#dce9ff";
  ctx.font = "bold 14px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Mês atual", cx, cy - 4);
  ctx.font = "600 12px Inter, sans-serif";
  ctx.fillText(toCurrency(totals.balance), cx, cy + 16);
}