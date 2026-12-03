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

const MAX_RULES = 100;
const MAX_PATTERNS_PER_RULE = 50;
const MAX_PATTERN_LENGTH = 256;

// Cache last processed state per tab to avoid redundant work on rapid onUpdated events
const lastProcessedState = new Map();

/**
 * Retrieves and sanitizes rules strictly from chrome.storage.local.
 */
async function getValidatedRules() {
  try {
    const localData = await chrome.storage.local.get({ rules: [] });
    return sanitizeRules(localData.rules);
  } catch {
    return [];
  }
}

/**
 * Strictly validates and bounds rule objects before compilation.
 */
function sanitizeRules(rules) {
  if (!Array.isArray(rules)) return [];

  return rules.slice(0, MAX_RULES).reduce((acc, rule) => {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) return acc;

    const name = typeof rule.name === "string" ? rule.name.trim().slice(0, 64) : "";
    if (!name) return acc;

    const color = ALLOWED_COLORS.has(rule.color) ? rule.color : "grey";
    const enabled = rule.enabled !== false;

    const patterns = Array.isArray(rule.patterns)
      ? rule.patterns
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

/**
 * Only allow standard web URLs (http/https). Blocks browser internals,
 * file://, blob:, view-source:, devtools://, and custom enterprise schemes.
 */
function parseSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.length === 0) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Compiles a domain/wildcard pattern safely without ReDoS risk.
 * Supports patterns like:
 * - "github.com" (exact host or subdomain match)
 * - "*.github.com" (subdomains of github.com)
 * - "https://portal.corp.local/admin/*" (full URL prefix/wildcard)
 */
function matchesPattern(parsedUrl, pattern) {
  const lowerPattern = pattern.toLowerCase();
  const hostname = parsedUrl.hostname.toLowerCase();
  const fullUrl = `${hostname}${parsedUrl.pathname}${parsedUrl.search}`.toLowerCase();
  const href = parsedUrl.href.toLowerCase();

  const target =
    lowerPattern.startsWith("http://") || lowerPattern.startsWith("https://")
      ? href
      : lowerPattern.includes("/")
      ? fullUrl
      : hostname;

  const escaped = lowerPattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

  let regexSource;
  if (!lowerPattern.includes("/") && lowerPattern.startsWith("*.")) {
    const baseDomain = escaped.slice(3);
    regexSource = `^(?:[^./]+\\.)*${baseDomain}$`;
  } else {
    regexSource = `^${escaped.replace(/\*+/g, "[^\\s]*")}$`;
  }

  try {
    const regex = new RegExp(regexSource, "i");
    return regex.test(target);
  } catch {
    return false;
  }
}

/**
 * Finds the first enabled rule matching the given URL.
 */
function findMatchingRule(parsedUrl, rules) {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    for (const pattern of rule.patterns) {
      if (matchesPattern(parsedUrl, pattern)) {
        return rule;
      }
    }
  }
  return null;
}

/**
 * Evaluates a single tab and groups, moves, or ungroups it accordingly.
 */
async function evaluateTab(tab, preloadedRules = null) {
  if (!tab || typeof tab.id !== "number" || tab.id === chrome.tabs.TAB_ID_NONE) {
    return;
  }
  if (tab.pinned) {
    return;
  }

  const targetUrl = tab.pendingUrl || tab.url;
  const parsedUrl = parseSafeHttpUrl(targetUrl);

  const stateKey = `${targetUrl || ""}|${tab.groupId}`;
  if (lastProcessedState.get(tab.id) === stateKey) {
    return;
  }
  lastProcessedState.set(tab.id, stateKey);

  if (!parsedUrl) {
    if (tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) {
      try {
        await chrome.tabs.ungroup(tab.id);
      } catch {
        // Tab may have closed mid-flight
      }
    }
    return;
  }

  const rules = preloadedRules || (await getValidatedRules());
  const matchedRule = findMatchingRule(parsedUrl, rules);

  if (!matchedRule) {
    if (tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) {
      try {
        await chrome.tabs.ungroup(tab.id);
      } catch {
        // Ignore transient tab errors
      }
    }
    return;
  }

  try {
    const existingGroups = await chrome.tabGroups.query({
      windowId: tab.windowId,
      title: matchedRule.name
    });

    if (existingGroups.length > 0) {
      const targetGroup = existingGroups[0];
      if (tab.groupId !== targetGroup.id) {
        await chrome.tabs.group({
          tabIds: [tab.id],
          groupId: targetGroup.id
        });
      }
      if (targetGroup.color !== matchedRule.color) {
        await chrome.tabGroups.update(targetGroup.id, {
          color: matchedRule.color
        });
      }
    } else {
      const newGroupId = await chrome.tabs.group({
        tabIds: [tab.id],
        createProperties: { windowId: tab.windowId }
      });
      await chrome.tabGroups.update(newGroupId, {
        title: matchedRule.name,
        color: matchedRule.color
      });
    }

    const updatedTab = await chrome.tabs.get(tab.id);
    lastProcessedState.set(tab.id, `${targetUrl}|${updatedTab.groupId}`);
  } catch {
    // Tab or window may have closed during async operation
  }
}

/**
 * Re-evaluates all open tabs across normal windows.
 */
async function evaluateAllTabs() {
  const rules = await getValidatedRules();
  const tabs = await chrome.tabs.query({ windowType: "normal" });
  lastProcessedState.clear();
  for (const tab of tabs) {
    await evaluateTab(tab, rules);
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  evaluateTab(tab);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "complete") {
    evaluateTab(tab);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  lastProcessedState.delete(tabId);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.rules) {
    evaluateAllTabs();
  }
});

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.runtime.onInstalled.addListener(() => {
  evaluateAllTabs();
});