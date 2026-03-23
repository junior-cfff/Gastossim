const STORAGE_KEY = "expense-organizer-local";
const STORAGE_BACKUP_KEY = "expense-organizer-local-backup";
const INDEXED_DB_NAME = "expense-organizer-db";
const INDEXED_DB_STORE = "snapshots";
const INDEXED_DB_RECORD_KEY = "latest-state";
const STATE_VERSION = 3;
const REMAINING_CHART_COLOR = "#ffffff";

const expenseForm = document.querySelector("#expense-form");
const incomeAmountInput = document.querySelector("#incomeAmount");
const addIncomeButton = document.querySelector("#addIncomeButton");
const expenseAmountInput = document.querySelector("#expenseAmount");
const expenseCategoryInput = document.querySelector("#expenseCategory");
const paymentMethodInput = document.querySelector("#paymentMethod");
const previousMonthButton = document.querySelector("#previousMonthButton");
const nextMonthButton = document.querySelector("#nextMonthButton");
const selectedMonthDisplay = document.querySelector("#selectedMonthDisplay");
const downloadBackupButton = document.querySelector("#downloadBackupButton");
const restoreBackupButton = document.querySelector("#restoreBackupButton");
const restoreBackupInput = document.querySelector("#restoreBackupInput");
const saveStatus = document.querySelector("#saveStatus");
const saveMeta = document.querySelector("#saveMeta");
const formMessage = document.querySelector("#formMessage");
const expenseList = document.querySelector("#expenseList");
const categoryLegend = document.querySelector("#categoryLegend");
const chartCanvas = document.querySelector("#expenseChart");
const chartHint = document.querySelector("#chartHint");
const chartTotalLabel = document.querySelector("#chartTotalLabel");
const cursorCanvas = document.querySelector("#cursorParticles");
const cursorAura = document.querySelector("#cursorAura");
const panels = Array.from(document.querySelectorAll(".panel"));

const resultFields = {
  currentMonthLabel: document.querySelector("#currentMonthLabel"),
  historyMonthLabel: document.querySelector("#historyMonthLabel"),
  totalBalanceValue: document.querySelector("#totalBalanceValue"),
  totalIncomeValue: document.querySelector("#totalIncomeValue"),
  totalSpentValue: document.querySelector("#totalSpentValue"),
  monthIncomeValue: document.querySelector("#monthIncomeValue"),
  monthSpentValue: document.querySelector("#monthSpentValue"),
  topCategoryValue: document.querySelector("#topCategoryValue"),
  topCategoryAmountValue: document.querySelector("#topCategoryAmountValue"),
  movementCountValue: document.querySelector("#movementCountValue"),
  averageExpenseValue: document.querySelector("#averageExpenseValue"),
  totalBalanceCard: document.querySelector("#totalBalanceCard"),
  totalSpentCard: document.querySelector("#totalSpentCard"),
};

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
});

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

let appState = loadState();
let lastRenderedSummary = null;
let selectedMonthKey = getCurrentMonthValue();
const persistenceState = {
  indexedDbAvailable: false,
  persistentStorageGranted: false,
};

initializeApp();

function initializeApp() {
  setInitialValues();
  attachEvents();
  clearIncomeField();
  renderAll();
  refreshSaveIndicators();
  initCursorEffect();
  initializePersistenceInBackground();
}

function setInitialValues() {
  selectedMonthKey = getPreferredMonthFromState(appState);
  updateSelectedMonthDisplay();
  paymentMethodInput.value = "Débito";
}

function attachEvents() {
  expenseForm.addEventListener("submit", handleExpenseSubmit);
  addIncomeButton.addEventListener("click", handleIncomeSubmit);
  incomeAmountInput.addEventListener("input", handleNumericFieldInput);
  incomeAmountInput.addEventListener("blur", handleIncomeAmountBlur);
  incomeAmountInput.addEventListener("keydown", handleIncomeKeyDown);
  expenseAmountInput.addEventListener("input", handleNumericFieldInput);
  expenseAmountInput.addEventListener("blur", handleExpenseAmountBlur);
  previousMonthButton.addEventListener("click", () => changeSelectedMonth(-1));
  nextMonthButton.addEventListener("click", () => changeSelectedMonth(1));
  downloadBackupButton.addEventListener("click", handleDownloadBackup);
  restoreBackupButton.addEventListener("click", () => restoreBackupInput.click());
  restoreBackupInput.addEventListener("change", handleRestoreBackup);
  expenseList.addEventListener("click", handleExpenseListClick);
  window.addEventListener("resize", handleWindowResize, { passive: true });
  window.addEventListener("pagehide", persistStateLocally);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      persistStateLocally();
    }
  });
}

function handleNumericFieldInput(event) {
  event.target.value = sanitizeNumericInput(event.target.value);
}

function handleIncomeKeyDown(event) {
  if (event.key !== "Enter") {
    return;
  }

  event.preventDefault();
  handleIncomeSubmit();
}

function handleIncomeAmountBlur() {
  const rawValue = incomeAmountInput.value.trim();

  if (!rawValue) {
    clearMessage();
    return;
  }

  const parsedValue = parseFlexibleNumber(rawValue);
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    setMessage("Informe um valor válido.", "error");
    return;
  }

  incomeAmountInput.value = formatNumberInput(parsedValue);
}

function handleExpenseAmountBlur() {
  const rawValue = expenseAmountInput.value.trim();

  if (!rawValue) {
    return;
  }

  const parsedValue = parseFlexibleNumber(rawValue);
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    setMessage("Informe um valor de gasto válido.", "error");
    return;
  }

  expenseAmountInput.value = formatNumberInput(parsedValue);
}

function sanitizeNumericInput(value) {
  const cleanedValue = value.replace(/[^\d.,]/g, "");

  if (!cleanedValue) {
    return "";
  }

  const lastSeparatorIndex = Math.max(
    cleanedValue.lastIndexOf(","),
    cleanedValue.lastIndexOf(".")
  );

  if (lastSeparatorIndex === -1) {
    return cleanedValue;
  }

  const integerPart = cleanedValue.slice(0, lastSeparatorIndex).replace(/[.,]/g, "");
  const decimalSeparator = cleanedValue.charAt(lastSeparatorIndex);
  const decimalPart = cleanedValue
    .slice(lastSeparatorIndex + 1)
    .replace(/[.,]/g, "")
    .slice(0, 2);

  return `${integerPart}${decimalSeparator}${decimalPart}`;
}

function handleExpenseSubmit(event) {
  event.preventDefault();

  try {
    const expense = readExpenseForm();
    appState.expenses.unshift(expense);
    saveState();

    setSelectedMonth(expense.date.slice(0, 7));
    resetExpenseFields();
    renderAll();
    setMessage("Gasto adicionado com sucesso.", "success");
  } catch (error) {
    setMessage(error.message, "error");
  }
}

function handleIncomeSubmit() {
  try {
    const income = readIncomeForm();
    appState.incomes.unshift(income);
    saveState();

    setSelectedMonth(income.date.slice(0, 7));
    clearIncomeField();
    renderAll();
    setMessage("Valor adicionado com sucesso.", "success");
  } catch (error) {
    setMessage(error.message, "error");
  }
}

function handleDownloadBackup() {
  try {
    const snapshot = createStateSnapshot(appState);
    const payload = {
      app: "organizador-de-gastos",
      version: STATE_VERSION,
      exportedAt: new Date().toISOString(),
      state: snapshot,
    };

    const fileContent = JSON.stringify(payload, null, 2);
    const blob = new Blob([fileContent], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const timestamp = formatFileTimestamp(new Date());

    link.href = url;
    link.download = `backup-gastos-${timestamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setMessage("Backup baixado com sucesso.", "success");
  } catch (error) {
    console.warn("Não foi possível gerar o backup.", error);
    setMessage("Não foi possível gerar o backup.", "error");
  }
}

async function handleRestoreBackup(event) {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const restoredState = normalizePersistedState(parsed.state ?? parsed);

    if (!restoredState.expenses.length && !restoredState.incomes.length) {
      throw new Error("O arquivo não possui dados válidos para restaurar.");
    }

    appState = restoredState;
    saveState();

    const bestMonth = getPreferredMonthFromState(restoredState);
    setSelectedMonth(bestMonth);
    renderAll();
    setMessage("Backup restaurado com sucesso.", "success");
  } catch (error) {
    console.warn("Não foi possível restaurar o backup.", error);
    setMessage("Não foi possível restaurar esse backup.", "error");
  } finally {
    restoreBackupInput.value = "";
  }
}

function handleExpenseListClick(event) {
  const button = event.target.closest("[data-expense-id]");

  if (!button) {
    return;
  }

  const expenseId = button.dataset.expenseId;
  const expense = appState.expenses.find((item) => item.id === expenseId);
  const income = appState.incomes.find((item) => item.id === expenseId);

  if (!expense && !income) {
    return;
  }

  appState.expenses = appState.expenses.filter((item) => item.id !== expenseId);
  appState.incomes = appState.incomes.filter((item) => item.id !== expenseId);
  saveState();
  renderAll();
  setMessage(income ? "Valor removido com sucesso." : "Gasto removido com sucesso.", "success");
}

function handleWindowResize() {
  if (!lastRenderedSummary) {
    return;
  }

  renderChart(lastRenderedSummary);
}

function readIncomeForm() {
  const monthKey = selectedMonthKey;
  const amount = parseFlexibleNumber(incomeAmountInput.value.trim());

  if (!monthKey) {
    throw new Error("Escolha o mês em que você recebeu esse valor.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Informe um valor válido.");
  }

  return {
    id: createEntryId("income"),
    date: getAutomaticEntryDate(monthKey),
    amount,
    createdAt: new Date().toISOString(),
  };
}

function readExpenseForm() {
  const monthKey = selectedMonthKey;
  const date = getAutomaticEntryDate(monthKey);
  const amount = parseFlexibleNumber(expenseAmountInput.value.trim());
  const category = normalizeText(expenseCategoryInput.value);
  const paymentMethod = paymentMethodInput.value;

  if (!monthKey) {
    throw new Error("Escolha o mês do lançamento.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Informe um valor de gasto válido.");
  }

  if (!category) {
    throw new Error("Informe a categoria do gasto.");
  }

  return {
    id: createEntryId("expense"),
    date,
    amount,
    category,
    paymentMethod,
    createdAt: new Date().toISOString(),
  };
}

function clearIncomeField() {
  incomeAmountInput.value = "";
}

function resetExpenseFields() {
  expenseAmountInput.value = "";
  expenseCategoryInput.value = "";
  paymentMethodInput.value = "Débito";
}

function renderAll() {
  const monthKey = selectedMonthKey || getCurrentMonthValue();
  const monthExpenses = getExpensesForMonth(monthKey);
  const monthIncomes = getIncomesForMonth(monthKey);
  const monthMovements = getMovementsForMonth(monthKey);
  const summary = calculateSummary({
    allIncomes: appState.incomes,
    allExpenses: appState.expenses,
    monthIncomes,
    monthExpenses,
    monthMovements,
  });

  lastRenderedSummary = summary;

  renderLabels(monthKey, monthMovements.length);
  renderSummary(summary);
  renderChart(summary);
  renderLegend(summary);
  renderMovementList(monthMovements, summary);
}

function changeSelectedMonth(offset) {
  setSelectedMonth(shiftMonthKey(selectedMonthKey, offset));
  clearMessage();
  renderAll();
}

function setSelectedMonth(monthKey) {
  selectedMonthKey = monthKey;
  updateSelectedMonthDisplay();
}

function updateSelectedMonthDisplay() {
  if (!selectedMonthDisplay) {
    return;
  }

  selectedMonthDisplay.textContent = formatMonthLabel(selectedMonthKey);
}

function renderLabels(monthKey, movementCount) {
  const monthLabel = formatMonthLabel(monthKey);
  const launchText = movementCount === 1 ? "1 movimentação" : `${movementCount} movimentações`;

  resultFields.currentMonthLabel.textContent = monthLabel;
  resultFields.historyMonthLabel.textContent = `${launchText} em ${monthLabel}`;
}

function renderSummary(summary) {
  resultFields.totalBalanceValue.textContent = currencyFormatter.format(summary.totalBalance);
  resultFields.totalIncomeValue.textContent = currencyFormatter.format(summary.totalIncome);
  resultFields.totalSpentValue.textContent = currencyFormatter.format(summary.totalSpent);
  resultFields.monthIncomeValue.textContent = currencyFormatter.format(summary.monthIncome);
  resultFields.monthSpentValue.textContent = currencyFormatter.format(summary.monthSpent);
  resultFields.topCategoryValue.textContent = summary.topCategory;
  resultFields.topCategoryAmountValue.textContent = currencyFormatter.format(summary.topCategoryAmount);
  resultFields.movementCountValue.textContent = String(summary.movementCount);
  resultFields.averageExpenseValue.textContent = currencyFormatter.format(summary.averageExpense);

  resultFields.totalBalanceCard.classList.toggle("warning", summary.totalBalance < 0);
  resultFields.totalSpentCard.classList.toggle("warning", summary.totalSpent > summary.totalIncome && summary.totalIncome > 0);

  if (summary.totalIncome <= 0) {
    chartHint.textContent = "Adicione um valor para começar";
    chartTotalLabel.textContent = "Nenhum valor adicionado ainda";
  } else if (summary.totalBalance > 0) {
    chartHint.textContent = `${formatPercent(summary.balanceShare)} disponível`;
    chartTotalLabel.textContent = `Disponível agora: ${currencyFormatter.format(summary.totalBalance)}`;
  } else {
    chartHint.textContent = "Você já gastou todo o dinheiro recebido";
    chartTotalLabel.textContent = `Total gasto: ${currencyFormatter.format(summary.totalSpent)}`;
  }
}

function renderLegend(summary) {
  categoryLegend.replaceChildren();

  if (summary.chartBreakdown.length === 0) {
    categoryLegend.appendChild(createEmptyBlock("Adicione um valor para começar."));
    return;
  }

  summary.chartBreakdown.forEach((item) => {
    const legendItem = document.createElement("article");
    legendItem.className = "legend-item";

    const colorDot = document.createElement("span");
    colorDot.className = "legend-color";
    colorDot.style.background = item.color;

    const legendMain = document.createElement("div");
    legendMain.className = "legend-main";

    const categoryName = document.createElement("strong");
    categoryName.textContent = item.label;

    const categoryCount = document.createElement("span");
    categoryCount.textContent = item.kind === "remaining"
      ? "Valor disponível"
      : item.count === 1
        ? "1 gasto"
        : `${item.count} gastos`;

    legendMain.append(categoryName, categoryCount);

    const legendValues = document.createElement("div");
    legendValues.className = "legend-values";

    const categoryAmount = document.createElement("strong");
    categoryAmount.textContent = currencyFormatter.format(item.total);

    const categoryPercent = document.createElement("span");
    categoryPercent.textContent = formatPercent(item.percentage);

    legendValues.append(categoryAmount, categoryPercent);
    legendItem.append(colorDot, legendMain, legendValues);
    categoryLegend.appendChild(legendItem);
  });
}

function renderMovementList(movements, summary) {
  expenseList.replaceChildren();

  if (movements.length === 0) {
    expenseList.appendChild(createEmptyBlock("Ainda não há movimentações nesse mês."));
    return;
  }

  movements.forEach((movement) => {
    const item = document.createElement("article");
    item.className = "expense-item";

    const main = document.createElement("div");
    main.className = "expense-main";

    const title = document.createElement("p");
    title.className = "expense-title";
    title.textContent = movement.type === "income" ? "Dinheiro" : movement.category;

    const meta = document.createElement("div");
    meta.className = "expense-meta";
    meta.append(createBadge(movement.type === "income" ? "Ganho" : "Gasto"));
    meta.append(createBadge(formatDate(movement.date), true));
    if (movement.type === "expense") {
      meta.append(createBadge(movement.paymentMethod, true));
    }

    main.append(title, meta);

    const side = document.createElement("div");
    side.className = "expense-side";

    const amount = document.createElement("strong");
    amount.textContent = movement.type === "income"
      ? `+ ${currencyFormatter.format(movement.amount)}`
      : `- ${currencyFormatter.format(movement.amount)}`;

    const share = document.createElement("span");
    if (movement.type === "income") {
      share.textContent = summary.totalIncome > 0
        ? `${formatPercent((movement.amount / summary.totalIncome) * 100)} do total recebido`
        : "Entrada";
    } else {
      share.textContent = summary.totalIncome > 0
        ? `${formatPercent((movement.amount / summary.totalIncome) * 100)} do total recebido`
        : "Saída";
    }

    side.append(amount, share);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-button";
    removeButton.dataset.expenseId = movement.id;
    removeButton.textContent = "Excluir";

    item.append(main, side, removeButton);
    expenseList.appendChild(item);
  });
}

function renderChart(summary) {
  if (!chartCanvas) {
    return;
  }

  if (summary.chartBreakdown.length === 0) {
    chartCanvas.style.background = "#ffffff";
    chartCanvas.setAttribute("aria-label", "Gráfico de pizza sem valores");
    return;
  }

  let accumulatedPercent = 0;
  const segments = summary.chartBreakdown.map((item, index) => {
    const start = accumulatedPercent;
    const end = index === summary.chartBreakdown.length - 1 ? 100 : accumulatedPercent + item.percentage;
    accumulatedPercent = end;
    return `${item.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
  });

  chartCanvas.style.background = [
    "radial-gradient(circle at center, rgba(255, 255, 255, 0.06), transparent 62%)",
    `conic-gradient(from -90deg, ${segments.join(", ")})`,
  ].join(", ");
  chartCanvas.setAttribute(
    "aria-label",
    `Gráfico de pizza do dinheiro. Base total: ${currencyFormatter.format(summary.chartBase)}`
  );
}

function calculateSummary({ allIncomes, allExpenses, monthIncomes, monthExpenses, monthMovements }) {
  const totalIncome = allIncomes.reduce((total, income) => total + income.amount, 0);
  const totalSpent = allExpenses.reduce((total, expense) => total + expense.amount, 0);
  const totalBalance = totalIncome - totalSpent;
  const monthIncome = monthIncomes.reduce((total, income) => total + income.amount, 0);
  const monthSpent = monthExpenses.reduce((total, expense) => total + expense.amount, 0);
  const monthBalance = monthIncome - monthSpent;
  const averageExpense = monthExpenses.length > 0 ? monthSpent / monthExpenses.length : 0;
  const categoryMap = new Map();
  const chartColorMap = getDistinctChartColorMap(allExpenses.map((expense) => expense.category));

  monthExpenses.forEach((expense) => {
    const current = categoryMap.get(expense.category) || { total: 0, count: 0 };
    current.total += expense.amount;
    current.count += 1;
    categoryMap.set(expense.category, current);
  });

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, data]) => ({
      category,
      total: data.total,
      count: data.count,
      percentage: totalSpent > 0 ? (data.total / totalSpent) * 100 : 0,
      color: chartColorMap.get(category) || getFallbackChartColor(category),
    }))
    .sort((left, right) => right.total - left.total);

  const allExpenseCategoryMap = new Map();

  allExpenses.forEach((expense) => {
    const current = allExpenseCategoryMap.get(expense.category) || { total: 0, count: 0 };
    current.total += expense.amount;
    current.count += 1;
    allExpenseCategoryMap.set(expense.category, current);
  });

  const totalExpenseBreakdown = Array.from(allExpenseCategoryMap.entries())
    .map(([category, data]) => ({
      category,
      label: category,
      total: data.total,
      count: data.count,
      percentage: totalIncome > 0 ? (data.total / Math.max(totalIncome, totalSpent)) * 100 : 0,
      color: chartColorMap.get(category) || getFallbackChartColor(category),
      kind: "expense",
    }))
    .sort((left, right) => right.total - left.total);

  const chartBase = Math.max(totalIncome, totalSpent, 0);
  const chartBreakdown = [];

  if (chartBase > 0) {
    totalExpenseBreakdown.forEach((item) => {
      chartBreakdown.push({
        ...item,
        percentage: (item.total / chartBase) * 100,
      });
    });

    const availableAmount = Math.max(totalIncome - totalSpent, 0);
    if (availableAmount > 0) {
      chartBreakdown.push({
        label: "Disponível",
        total: availableAmount,
        count: 0,
        percentage: (availableAmount / chartBase) * 100,
        color: REMAINING_CHART_COLOR,
        kind: "remaining",
      });
    }
  }

  const topCategory = categoryBreakdown[0]?.category || "Sem gastos";
  const topCategoryAmount = categoryBreakdown[0]?.total || 0;

  return {
    totalIncome,
    totalSpent,
    totalBalance,
    monthIncome,
    monthSpent,
    monthBalance,
    topCategory,
    topCategoryAmount,
    movementCount: monthMovements.length,
    averageExpense,
    categoryBreakdown,
    balanceShare: totalIncome > 0 && totalBalance > 0 ? (totalBalance / totalIncome) * 100 : 0,
    chartBase,
    chartBreakdown,
  };
}

function getExpensesForMonth(monthKey) {
  return appState.expenses
    .filter((expense) => expense.date.slice(0, 7) === monthKey)
    .sort(sortExpensesDescending);
}

function getIncomesForMonth(monthKey) {
  return appState.incomes
    .filter((income) => income.date.slice(0, 7) === monthKey)
    .sort(sortExpensesDescending);
}

function getMovementsForMonth(monthKey) {
  return [
    ...getIncomesForMonth(monthKey).map((income) => ({ ...income, type: "income" })),
    ...getExpensesForMonth(monthKey).map((expense) => ({ ...expense, type: "expense" })),
  ].sort(sortExpensesDescending);
}

function sortExpensesDescending(left, right) {
  const leftDate = `${left.date}-${left.createdAt}`;
  const rightDate = `${right.date}-${right.createdAt}`;
  return rightDate.localeCompare(leftDate);
}

function createBadge(text, isMuted = false) {
  const badge = document.createElement("span");
  badge.className = isMuted ? "badge muted" : "badge";
  badge.textContent = text;
  return badge;
}

function createEmptyBlock(text) {
  const empty = document.createElement("div");
  empty.className = "empty-state";
  empty.textContent = text;
  return empty;
}

function loadState() {
  const primaryState = loadStateFromLocalStorageKey(STORAGE_KEY);
  const backupState = loadStateFromLocalStorageKey(STORAGE_BACKUP_KEY);

  return chooseNewestState(primaryState, backupState) ?? createEmptyStateSnapshot();
}

function saveState() {
  appState = createStateSnapshot(appState);
  persistStateLocally();
  persistStateInIndexedDb(appState);
}

function persistStateLocally() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    localStorage.setItem(STORAGE_BACKUP_KEY, JSON.stringify(appState));
    refreshSaveIndicators();
  } catch (error) {
    console.warn("Não foi possível salvar os gastos localmente.", error);
    refreshSaveIndicators("Falha ao salvar localmente");
  }
}

async function persistStateInIndexedDb(state) {
  try {
    await saveStateToIndexedDb(state);
    persistenceState.indexedDbAvailable = true;
    refreshSaveIndicators();
  } catch (error) {
    console.warn("Não foi possível salvar no IndexedDB.", error);
    refreshSaveIndicators("Salvo no backup local");
  }
}

async function initializePersistenceInBackground() {
  persistenceState.persistentStorageGranted = await requestPersistentStorage();

  try {
    const indexedDbState = await loadStateFromIndexedDb();

    if (indexedDbState) {
      persistenceState.indexedDbAvailable = true;

      if (isStateNewer(indexedDbState, appState)) {
        appState = indexedDbState;
        selectedMonthKey = getPreferredMonthFromState(appState);
        updateSelectedMonthDisplay();
        clearIncomeField();
        renderAll();
      } else {
        await saveStateToIndexedDb(appState);
      }
    } else {
      await saveStateToIndexedDb(appState);
      persistenceState.indexedDbAvailable = true;
    }
  } catch (error) {
    console.warn("Não foi possível carregar o backup reforçado.", error);
  }

  refreshSaveIndicators();
}

function createEmptyStateSnapshot() {
  return {
    version: STATE_VERSION,
    updatedAt: "",
    incomes: [],
    expenses: [],
  };
}

function createStateSnapshot(state) {
  return normalizePersistedState({
    version: STATE_VERSION,
    updatedAt: new Date().toISOString(),
    incomes: state.incomes,
    expenses: state.expenses,
  });
}

function normalizePersistedState(value) {
  if (!value || typeof value !== "object") {
    return createEmptyStateSnapshot();
  }

  const incomes = sanitizeIncomes(value.incomes);
  const migratedBudgetIncomes = migrateLegacyBudgetsToIncomes(value.budgets, incomes);

  return {
    version: Number.isInteger(value.version) ? value.version : STATE_VERSION,
    updatedAt: normalizeIsoDate(value.updatedAt),
    incomes: [...migratedBudgetIncomes, ...incomes],
    expenses: sanitizeExpenses(value.expenses),
  };
}

function normalizeIsoDate(value) {
  const timestamp = Date.parse(typeof value === "string" ? value : "");
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
}

function loadStateFromLocalStorageKey(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return null;
    }

    return normalizePersistedState(JSON.parse(raw));
  } catch (error) {
    console.warn("Não foi possível ler um dos backups locais.", error);
    return null;
  }
}

function chooseNewestState(...states) {
  const validStates = states.filter(Boolean);

  if (validStates.length === 0) {
    return null;
  }

  return validStates.reduce((newestState, currentState) => {
    return isStateNewer(currentState, newestState) ? currentState : newestState;
  });
}

function isStateNewer(left, right) {
  return getStateTimestamp(left) > getStateTimestamp(right);
}

function getStateTimestamp(state) {
  const timestamp = Date.parse(state?.updatedAt || "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function refreshSaveIndicators(customStatus) {
  if (!saveStatus || !saveMeta) {
    return;
  }

  const lastSaved = appState.updatedAt
    ? `Último salvamento: ${formatDateTime(appState.updatedAt)}`
    : "Último salvamento: —";

  saveMeta.textContent = lastSaved;

  if (customStatus) {
    saveStatus.textContent = customStatus;
    return;
  }

  if (persistenceState.indexedDbAvailable && persistenceState.persistentStorageGranted) {
    saveStatus.textContent = "Salvo com proteção reforçada";
    return;
  }

  if (persistenceState.indexedDbAvailable) {
    saveStatus.textContent = "Salvo com backup duplo";
    return;
  }

  saveStatus.textContent = "Salvo no navegador";
}

async function requestPersistentStorage() {
  try {
    if (!navigator.storage || !navigator.storage.persisted || !navigator.storage.persist) {
      return false;
    }

    const alreadyPersisted = await navigator.storage.persisted();
    if (alreadyPersisted) {
      return true;
    }

    return navigator.storage.persist();
  } catch (error) {
    console.warn("Não foi possível pedir armazenamento persistente.", error);
    return false;
  }
}

function openStateDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB indisponível."));
      return;
    }

    const request = indexedDB.open(INDEXED_DB_NAME, 1);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(INDEXED_DB_STORE)) {
        database.createObjectStore(INDEXED_DB_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Falha ao abrir o IndexedDB."));
  });
}

async function loadStateFromIndexedDb() {
  const database = await openStateDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(INDEXED_DB_STORE, "readonly");
    const store = transaction.objectStore(INDEXED_DB_STORE);
    const request = store.get(INDEXED_DB_RECORD_KEY);

    request.onsuccess = () => {
      database.close();
      resolve(request.result ? normalizePersistedState(request.result) : null);
    };

    request.onerror = () => {
      database.close();
      reject(request.error || new Error("Falha ao ler o IndexedDB."));
    };
  });
}

async function saveStateToIndexedDb(state) {
  const database = await openStateDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(INDEXED_DB_STORE, "readwrite");
    const store = transaction.objectStore(INDEXED_DB_STORE);

    store.put(state, INDEXED_DB_RECORD_KEY);

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Falha ao salvar no IndexedDB."));
    };
  });
}

function sanitizeIncomes(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((income) => ({
      id: typeof income.id === "string" ? income.id : createEntryId("income"),
      date: typeof income.date === "string" ? income.date : "",
      amount: Number(income.amount),
      createdAt: typeof income.createdAt === "string" ? income.createdAt : new Date().toISOString(),
    }))
    .filter((income) => /^\d{4}-\d{2}-\d{2}$/.test(income.date) && Number.isFinite(income.amount) && income.amount > 0);
}

function sanitizeExpenses(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((expense) => ({
      id: typeof expense.id === "string" ? expense.id : createEntryId("expense"),
      date: typeof expense.date === "string" ? expense.date : "",
      amount: Number(expense.amount),
      category: normalizeText(typeof expense.category === "string" ? expense.category : ""),
      paymentMethod: normalizePaymentMethod(expense.paymentMethod),
      createdAt: typeof expense.createdAt === "string" ? expense.createdAt : new Date().toISOString(),
    }))
    .filter((expense) => {
      return (
        /^\d{4}-\d{2}-\d{2}$/.test(expense.date) &&
        Number.isFinite(expense.amount) &&
        expense.amount > 0 &&
        expense.category
      );
    });
}

function migrateLegacyBudgetsToIncomes(value, incomes) {
  if (!value || typeof value !== "object") {
    return [];
  }

  if (Array.isArray(incomes) && incomes.length > 0) {
    return [];
  }

  return Object.entries(value)
    .map(([monthKey, amount]) => {
      const parsedAmount = Number(amount);

      if (!/^\d{4}-\d{2}$/.test(monthKey) || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return null;
      }

      return {
        id: createEntryId("income"),
        date: `${monthKey}-01`,
        amount: parsedAmount,
        createdAt: new Date(`${monthKey}-01T12:00:00`).toISOString(),
      };
    })
    .filter(Boolean);
}

function normalizePaymentMethod(value) {
  const normalized = normalizeText(typeof value === "string" ? value : "");

  if (normalized === "Crédito") {
    return "Crédito";
  }

  return "Débito";
}

function formatNumberInput(value) {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }

  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function formatMonthLabel(monthKey) {
  const monthDate = new Date(`${monthKey}-01T12:00:00`);
  return capitalize(monthFormatter.format(monthDate));
}

function formatDate(dateValue) {
  return dateFormatter.format(new Date(`${dateValue}T12:00:00`));
}

function formatDateTime(dateValue) {
  return dateTimeFormatter.format(new Date(dateValue));
}

function formatFileTimestamp(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}-${hours}-${minutes}`;
}

function parseFlexibleNumber(value) {
  const raw = value.replace(/\s+/g, "");

  if (!raw) {
    return Number.NaN;
  }

  const commaIndex = raw.lastIndexOf(",");
  const dotIndex = raw.lastIndexOf(".");
  let normalized = raw;

  if (commaIndex !== -1 && dotIndex !== -1) {
    if (commaIndex > dotIndex) {
      normalized = raw.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = raw.replace(/,/g, "");
    }
  } else if (commaIndex !== -1) {
    normalized = raw.replace(",", ".");
  }

  return Number.parseFloat(normalized);
}

function getDistinctChartColorMap(categories) {
  const normalizedCategories = Array.from(
    new Set(
      categories
        .map((category) => normalizeCategorySeed(category))
        .filter(Boolean)
    )
  );

  const colorMap = new Map();
  if (normalizedCategories.length === 0) {
    return colorMap;
  }

  const orderedCategories = normalizedCategories
    .map((category) => ({
      category,
      hash: getStringHash(`${category}-order`),
    }))
    .sort((left, right) => left.hash - right.hash || left.category.localeCompare(right.category, "pt-BR"));

  const usedHues = [];
  const minimumHueDistance = getMinimumHueDistance(orderedCategories.length);

  orderedCategories.forEach((item) => {
    const baseHue = getStringHash(`${item.category}-hue`) % 360;
    const direction = getStringHash(`${item.category}-direction`) % 2 === 0 ? 1 : -1;
    const hue = findAvailableHue(baseHue, usedHues, minimumHueDistance, direction);
    const saturation = 74 + (getStringHash(`${item.category}-saturation`) % 18);
    const lightness = 48 + (getStringHash(`${item.category}-lightness`) % 12);

    usedHues.push(hue);
    colorMap.set(item.category, `hsl(${hue} ${saturation}% ${lightness}%)`);
  });

  return colorMap;
}

function getMinimumHueDistance(categoryCount) {
  if (categoryCount <= 5) {
    return 52;
  }

  if (categoryCount <= 8) {
    return 36;
  }

  if (categoryCount <= 12) {
    return 24;
  }

  return 16;
}

function findAvailableHue(baseHue, usedHues, minimumHueDistance, direction) {
  let candidateHue = normalizeHue(baseHue);
  let attempt = 0;

  while (attempt < 24) {
    const isFarEnough = usedHues.every((usedHue) => getHueDistance(candidateHue, usedHue) >= minimumHueDistance);
    if (isFarEnough) {
      return candidateHue;
    }

    attempt += 1;
    candidateHue = normalizeHue(baseHue + direction * attempt * 43);
  }

  return candidateHue;
}

function getHueDistance(leftHue, rightHue) {
  const distance = Math.abs(leftHue - rightHue);
  return Math.min(distance, 360 - distance);
}

function normalizeHue(value) {
  return ((value % 360) + 360) % 360;
}

function getFallbackChartColor(seed) {
  const safeSeed = normalizeCategorySeed(seed);
  const hue = getStringHash(`${safeSeed}-fallback`) % 360;
  const saturation = 78;
  const lightness = 54;

  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function getStringHash(seed) {
  const safeSeed = normalizeCategorySeed(seed);
  let hash = 0;

  for (let index = 0; index < safeSeed.length; index += 1) {
    hash = safeSeed.charCodeAt(index) + ((hash << 5) - hash);
    hash |= 0;
  }

  return Math.abs(hash);
}

function normalizeCategorySeed(value) {
  return (normalizeText(String(value || "gasto")) || "gasto").toLocaleLowerCase("pt-BR");
}

function normalizeText(value) {
  return value.replace(/\s+/g, " ").trim();
}

function capitalize(value) {
  if (!value) {
    return "";
  }

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function getCurrentMonthValue() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getPreferredMonthFromState(state) {
  const monthCandidates = new Set();

  (state?.incomes || []).forEach((income) => {
    const monthKey = income.date?.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(monthKey)) {
      monthCandidates.add(monthKey);
    }
  });

  (state?.expenses || []).forEach((expense) => {
    const monthKey = expense.date?.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(monthKey)) {
      monthCandidates.add(monthKey);
    }
  });

  if (monthCandidates.size === 0) {
    return getCurrentMonthValue();
  }

  return Array.from(monthCandidates).sort().at(-1) || getCurrentMonthValue();
}

function shiftMonthKey(monthKey, offset) {
  const [yearText, monthText] = monthKey.split("-");
  const year = Number.parseInt(yearText, 10);
  const monthIndex = Number.parseInt(monthText, 10) - 1;
  const shiftedDate = new Date(year, monthIndex + offset, 1);
  const shiftedYear = shiftedDate.getFullYear();
  const shiftedMonth = String(shiftedDate.getMonth() + 1).padStart(2, "0");
  return `${shiftedYear}-${shiftedMonth}`;
}

function getAutomaticEntryDate(monthKey) {
  const today = new Date();
  const [yearText, monthText] = monthKey.split("-");
  const year = Number.parseInt(yearText, 10);
  const monthIndex = Number.parseInt(monthText, 10) - 1;
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
  const day = Math.min(today.getDate(), lastDayOfMonth);
  return `${monthKey}-${String(day).padStart(2, "0")}`;
}

function createEntryId(type) {
  return `${type}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function setMessage(text, type) {
  formMessage.textContent = text;
  formMessage.className = `message ${type}`;
}

function clearMessage() {
  formMessage.textContent = "";
  formMessage.className = "message";
}

function initCursorEffect() {
  if (!cursorCanvas || !cursorAura || panels.length === 0) {
    return;
  }

  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!canHover || prefersReducedMotion) {
    return;
  }

  const context = cursorCanvas.getContext("2d");
  if (!context) {
    return;
  }

  const particles = [];
  const pointer = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    targetX: window.innerWidth / 2,
    targetY: window.innerHeight / 2,
    active: false,
  };

  function resizeCanvas() {
    const ratio = window.devicePixelRatio || 1;
    cursorCanvas.width = Math.floor(window.innerWidth * ratio);
    cursorCanvas.height = Math.floor(window.innerHeight * ratio);
    cursorCanvas.style.width = `${window.innerWidth}px`;
    cursorCanvas.style.height = `${window.innerHeight}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function updateAuraPosition() {
    document.body.style.setProperty("--cursor-x", `${pointer.x}px`);
    document.body.style.setProperty("--cursor-y", `${pointer.y}px`);
  }

  function isInsidePanel(clientX, clientY) {
    return panels.some((panel) => {
      const rect = panel.getBoundingClientRect();
      return (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      );
    });
  }

  function setCursorEffectState(isActive) {
    document.body.classList.toggle("cursor-active", isActive);
  }

  function spawnParticles(clientX, clientY, movementX, movementY) {
    const intensity = Math.max(2, Math.min(7, Math.round((Math.abs(movementX) + Math.abs(movementY)) / 6) || 3));

    for (let index = 0; index < intensity; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.5 + Math.random() * 1.6 + intensity * 0.04;
      particles.push({
        x: clientX + (Math.random() - 0.5) * 14,
        y: clientY + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed + movementX * 0.03,
        vy: Math.sin(angle) * speed + movementY * 0.03,
        life: 1,
        decay: 0.014 + Math.random() * 0.02,
        size: 1.8 + Math.random() * 3.4,
      });
    }

    if (particles.length > 90) {
      particles.splice(0, particles.length - 90);
    }
  }

  function renderFrame() {
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);

    pointer.x += (pointer.targetX - pointer.x) * 0.18;
    pointer.y += (pointer.targetY - pointer.y) * 0.18;
    updateAuraPosition();

    particles.forEach((particle) => {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vx *= 0.97;
      particle.vy *= 0.97;
      particle.life -= particle.decay;
    });

    for (let index = particles.length - 1; index >= 0; index -= 1) {
      if (particles[index].life <= 0) {
        particles.splice(index, 1);
      }
    }

    particles.forEach((particle) => {
      context.beginPath();
      context.fillStyle = `rgba(135, 247, 163, ${particle.life * 0.75})`;
      context.shadowColor = "rgba(135, 247, 163, 0.42)";
      context.shadowBlur = 12;
      context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      context.fill();
    });

    requestAnimationFrame(renderFrame);
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("scroll", () => {
    if (!pointer.active) {
      return;
    }

    setCursorEffectState(!isInsidePanel(pointer.targetX, pointer.targetY));
  }, { passive: true });

  window.addEventListener("mousemove", (event) => {
    const movementX = event.movementX || event.clientX - pointer.targetX;
    const movementY = event.movementY || event.clientY - pointer.targetY;
    const shouldShowEffect = !isInsidePanel(event.clientX, event.clientY);

    pointer.targetX = event.clientX;
    pointer.targetY = event.clientY;

    if (!pointer.active) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
    }

    setCursorEffectState(shouldShowEffect);

    if (!shouldShowEffect) {
      return;
    }

    spawnParticles(event.clientX, event.clientY, movementX, movementY);
  });

  window.addEventListener("mouseleave", () => {
    setCursorEffectState(false);
  });

  resizeCanvas();
  updateAuraPosition();
  renderFrame();
}
