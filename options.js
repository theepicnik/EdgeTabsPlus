"use strict";

const ALLOWED_COLORS = new Set([
  "grey",
  "blue",
  "red",
  "yellow",
  "green",
  "pink",
  "purple",
  "cyan",
  "orange"
]);

const COLOR_HEX = {
  grey: "#64748b",
  blue: "#2563eb",
  red: "#dc2626",
  yellow: "#eab308",
  green: "#16a34a",
  pink: "#ec4899",
  purple: "#9333ea",
  cyan: "#06b6d4",
  orange: "#f97316"
};

const MAX_RULES = 100;
const MAX_PATTERNS_PER_RULE = 50;
const MAX_PATTERN_LENGTH = 256;
const MAX_IMPORT_BYTES = 100 * 1024; // 100 KB

let rules = [];
let editingIndex = -1;

const ruleForm = document.getElementById("ruleForm");
const ruleNameInput = document.getElementById("ruleName");
const ruleColorSelect = document.getElementById("ruleColor");
const rulePatternsInput = document.getElementById("rulePatterns");
const saveBtn = document.getElementById("saveBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");
const rulesList = document.getElementById("rulesList");
const statusEl = document.getElementById("status");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importFileInput = document.getElementById("importFile");

function showStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#dc2626" : "#2563eb";
}

function sanitizeRules(input) {
  if (!Array.isArray(input)) {
    throw new Error("Invalid format: expected an array of rules.");
  }
  if (input.length > MAX_RULES) {
    throw new Error(`Maximum ${MAX_RULES} rules allowed.`);
  }

  return input.reduce((acc, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return acc;

    const name = typeof item.name === "string" ? item.name.trim().slice(0, 64) : "";
    if (!name) return acc;

    const color = ALLOWED_COLORS.has(item.color) ? item.color : "blue";
    const enabled = item.enabled !== false;

    const patterns = Array.isArray(item.patterns)
      ? item.patterns
          .filter((p) => typeof p === "string")
          .map((p) => p.trim())
          .filter((p) => p.length > 0 && p.length <= MAX_PATTERN_LENGTH)
          .slice(0, MAX_PATTERNS_PER_RULE)
      : [];

    if (patterns.length > 0) {
      acc.push({ name, color, enabled, patterns });
    }
    return acc;
  }, []);
}

async function loadRules() {
  const localData = await chrome.storage.local.get({ rules: [] });
  rules = sanitizeRules(localData.rules);
}

async function persistRules(nextRules) {
  const clean = sanitizeRules(nextRules);
  await chrome.storage.local.set({ rules: clean });
  rules = clean;
  renderRules();
}

function renderRules() {
  rulesList.replaceChildren();

  if (rules.length === 0) {
    const empty = document.createElement("div");
    empty.className = "badge";
    empty.textContent = "No rules configured yet. Add a group title and domain patterns above.";
    rulesList.appendChild(empty);
    return;
  }

  rules.forEach((rule, index) => {
    const row = document.createElement("div");
    row.className = "rule-item";

    const info = document.createElement("div");
    info.className = "rule-info";

    const titleRow = document.createElement("div");
    titleRow.className = "rule-title";

    const dot = document.createElement("span");
    dot.className = "color-dot";
    dot.style.backgroundColor = COLOR_HEX[rule.color] || COLOR_HEX.blue;

    const titleText = document.createElement("span");
    titleText.textContent = rule.enabled ? rule.name : `${rule.name} (Disabled)`;

    titleRow.append(dot, titleText);

    const patternsEl = document.createElement("div");
    patternsEl.className = "rule-patterns";
    patternsEl.textContent = rule.patterns.join(", ");

    info.append(titleRow, patternsEl);

    const btnGroup = document.createElement("div");
    btnGroup.className = "rule-actions";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.textContent = rule.enabled ? "Disable" : "Enable";
    toggleBtn.addEventListener("click", async () => {
      const updated = rules.map((r, i) =>
        i === index ? { ...r, enabled: !r.enabled } : r
      );
      await persistRules(updated);
      showStatus("Rule status updated.");
    });

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => {
      editingIndex = index;
      ruleNameInput.value = rule.name;
      ruleColorSelect.value = rule.color;
      rulePatternsInput.value = rule.patterns.join("\n");
      saveBtn.textContent = "Update Rule";
      cancelEditBtn.hidden = false;
      ruleNameInput.focus();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", async () => {
      const updated = rules.filter((_, i) => i !== index);
      if (editingIndex === index) resetForm();
      await persistRules(updated);
      showStatus("Rule deleted.");
    });

    btnGroup.append(toggleBtn, editBtn, deleteBtn);
    row.append(info, btnGroup);
    rulesList.appendChild(row);
  });
}

function resetForm() {
  editingIndex = -1;
  ruleForm.reset();
  saveBtn.textContent = "Add Rule";
  cancelEditBtn.hidden = true;
}

ruleForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = ruleNameInput.value.trim().slice(0, 64);
  const color = ALLOWED_COLORS.has(ruleColorSelect.value)
    ? ruleColorSelect.value
    : "blue";

  const patterns = rulePatternsInput.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.length <= MAX_PATTERN_LENGTH)
    .slice(0, MAX_PATTERNS_PER_RULE);

  if (!name || patterns.length === 0) {
    showStatus("Enter a group title and at least one valid URL/domain pattern.", true);
    return;
  }

  try {
    const nextRules = [...rules];
    if (editingIndex >= 0 && editingIndex < nextRules.length) {
      nextRules[editingIndex] = {
        name,
        color,
        enabled: nextRules[editingIndex].enabled,
        patterns
      };
    } else {
      if (nextRules.length >= MAX_RULES) {
        showStatus(`Maximum of ${MAX_RULES} rules reached.`, true);
        return;
      }
      nextRules.push({ name, color, enabled: true, patterns });
    }

    await persistRules(nextRules);
    resetForm();
    showStatus("Rules saved.");
  } catch (err) {
    showStatus(err.message || "Failed to save rules.", true);
  }
});

cancelEditBtn.addEventListener("click", () => {
  resetForm();
  showStatus("");
});

exportBtn.addEventListener("click", () => {
  const payload = JSON.stringify({ version: "1.2.0", rules }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "edgetabsplus-rules.json";
  link.click();
  URL.revokeObjectURL(url);
  showStatus("Rules exported to edgetabsplus-rules.json.");
});

importBtn.addEventListener("click", () => {
  importFileInput.value = "";
  importFileInput.click();
});

importFileInput.addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  if (file.size > MAX_IMPORT_BYTES) {
    showStatus("Import failed: file exceeds 100 KB limit.", true);
    return;
  }

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const candidateRules = Array.isArray(parsed) ? parsed : parsed?.rules;
    const sanitized = sanitizeRules(candidateRules);

    if (sanitized.length === 0) {
      showStatus("No valid rules found in the imported file.", true);
      return;
    }

    await persistRules(sanitized);
    resetForm();
    showStatus(`Imported ${sanitized.length} rule(s) successfully.`);
  } catch (err) {
    showStatus(`Import failed: ${err.message || "invalid JSON"}`, true);
  }
});

(async () => {
  await loadRules();
  renderRules();
})();