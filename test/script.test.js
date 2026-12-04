const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const scriptSource = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

function createClassList() {
  const values = new Set();
  return {
    add: (...names) => names.forEach((name) => values.add(name)),
    remove: (...names) => names.forEach((name) => values.delete(name)),
    contains: (name) => values.has(name),
    toggle: (name, force) => {
      const enabled = force === undefined ? !values.has(name) : force;
      if (enabled) values.add(name);
      else values.delete(name);
      return enabled;
    },
  };
}

function createElement(id = "") {
  const listeners = {};
  const label = { textContent: "" };
  return {
    id,
    classList: createClassList(),
    dataset: {},
    href: "",
    innerHTML: "",
    innerText: "",
    textContent: "",
    value: "",
    style: {},
    addEventListener: (type, handler) => {
      listeners[type] = handler;
    },
    closest: () => null,
    focus: () => {},
    querySelector: (selector) => (selector === "span" ? label : null),
    scrollIntoView: () => {},
    _label: label,
    _listeners: listeners,
  };
}

function createRuntime(overrides = {}) {
  const ids = new Map();
  const getElement = (id) => {
    if (!ids.has(id)) ids.set(id, createElement(id));
    return ids.get(id);
  };
  const footer = createElement("modal-footer");
  const tabs = ["All", "Software", "Course", "OS", "Programming"].map((type) => {
    const tab = createElement();
    tab.dataset.type = type;
    return tab;
  });
  const document = {
    documentElement: createElement("html"),
    getElementById: getElement,
    querySelector: (selector) => (selector === ".modal-footer" ? footer : null),
    querySelectorAll: (selector) => (selector === ".tab-btn" ? tabs : []),
  };
  const runtime = {
    URL,
    console,
    document,
    encodeURIComponent,
    decodeURIComponent,
    localStorage: { getItem: () => null, setItem: () => {} },
    setInterval: () => 1,
    window: { addEventListener: () => {}, scrollY: 0 },
    ...overrides,
  };
  runtime.globalThis = runtime;
  vm.createContext(runtime);
  vm.runInContext(scriptSource, runtime);
  return { runtime, ids, getElement, footer };
}

function evaluate(runtime, expression) {
  return vm.runInContext(expression, runtime);
}

test("Chrome uses the exact available Telegram Link", () => {
  const { runtime } = createRuntime();
  const row = {
    "File Name": "Chrome",
    "Source Type": "https://t.me/Hyper_Vault/84/133",
    "Telegram Status": "available",
    "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_CHROME_TEST_TOKEN",
  };
  runtime.fixture = row;

  const action = evaluate(runtime, "resolveTelegramAction(fixture)");
  assert.equal(action.available, true);
  assert.equal(action.url, row["Telegram Link"]);
  assert.equal(action.label, "تحميل عبر تيليغرام");
  assert.notEqual(action.url, row["Source Type"]);
  assert.doesNotMatch(action.url, /[?&]text=/);
});

test("missing link, missing status, invalid URL, and unavailable status use request fallback", () => {
  const { runtime } = createRuntime();
  const cases = [
    { "Telegram Status": "available", "Telegram Link": "" },
    { "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_valid" },
    { "Telegram Status": "available", "Telegram Link": "javascript:alert(1)" },
    { "Telegram Status": "available", "Telegram Link": "https://t.me/Hyper_Vault/84/133" },
    { "Telegram Status": "available", "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=request" },
    { "Telegram Status": "unavailable", "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_valid" },
    { "Telegram Status": "pending_review", "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_valid" },
  ];

  for (const row of cases) {
    runtime.fixture = row;
    const action = evaluate(runtime, "resolveTelegramAction(fixture)");
    assert.equal(action.available, false);
    assert.equal(action.url, "https://t.me/HyperTeamITE_Bot?start=request");
    assert.equal(action.label, "طلب الملف عبر البوت");
  }
});

test("column lookup tolerates extra whitespace", () => {
  const { runtime } = createRuntime();
  runtime.fixture = {
    " Telegram Status ": " available ",
    "Telegram Link ": " https://t.me/HyperTeamITE_Bot?start=f_token-123 ",
  };
  const action = evaluate(runtime, "resolveTelegramAction(fixture)");
  assert.equal(action.available, true);
  assert.equal(action.url, "https://t.me/HyperTeamITE_Bot?start=f_token-123");
});

test("course actions distinguish YouTube from an original Telegram source", () => {
  const { runtime, getElement } = createRuntime();
  runtime.youtubeOnly = {
    "File Name": "YouTube course",
    Path: "Courses/YouTube",
    "Source Type": "https://www.youtube.com/watch?v=abc",
    _sourceType: "Course",
  };
  runtime.youtubeAndTelegram = {
    "File Name": "Registered course",
    Path: "Courses/Registered",
    "Source Type": "https://youtu.be/abc",
    "Telegram Status": "available",
    "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_courseToken",
    _sourceType: "Course",
  };
  runtime.vaultSource = {
    "File Name": "Vault source",
    Path: "Software/Vault",
    "Source Type": "https://t.me/Hyper_Vault/84/133",
    _sourceType: "Software",
  };

  evaluate(runtime, "allData = [youtubeOnly, youtubeAndTelegram, vaultSource]; renderResults()");
  const html = getElement("content-grid").innerHTML;
  assert.match(html, /https:\/\/www\.youtube\.com\/watch\?v=abc/);
  assert.match(html, /https:\/\/youtu\.be\/abc/);
  assert.match(html, /https:\/\/t\.me\/HyperTeamITE_Bot\?start=f_courseToken/);
  assert.match(html, /طلب الملف عبر البوت/);
  assert.doesNotMatch(html, /href="https:\/\/t\.me\/Hyper_Vault\/84\/133"/);
});

test("details modal displays Details and resolves the same available link and label as the card", () => {
  const { runtime, getElement } = createRuntime();
  runtime.fixture = {
    "File Name": "Chrome",
    Path: "Software/Browsers/Chrome.zip",
    " Details ": "متصفح سريع وآمن",
    "Telegram Status": "available",
    "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_modalToken",
    _sourceType: "Software",
  };

  evaluate(runtime, "allData = [fixture]; renderResults(); openDetailsModal(fixture)");
  assert.match(getElement("content-grid").innerHTML, /data-details-row-index="0"/);
  assert.match(getElement("content-grid").innerHTML, /https:\/\/t\.me\/HyperTeamITE_Bot\?start=f_modalToken/);
  assert.match(getElement("modal-tree-content").innerHTML, /متصفح سريع وآمن/);
  assert.equal(getElement("modal-title").innerText, "تفاصيل: Chrome");
  assert.equal(getElement("modal-bot-btn").href, runtime.fixture["Telegram Link"]);
  assert.equal(getElement("modal-bot-btn")._label.textContent, "تحميل عبر تيليغرام");
  assert.doesNotMatch(getElement("modal-bot-btn").href, /[?&]text=/);
});

test("details modal event delegation uses the original row without inline onclick handlers", () => {
  const { runtime, getElement } = createRuntime();
  runtime.fixture = {
    "File Name": "Delegated item",
    Details: "Delegated details",
    "Telegram Status": "unavailable",
    _sourceType: "Software",
  };
  evaluate(runtime, "allData = [fixture]; renderResults()");

  const button = createElement();
  button.dataset.detailsRowIndex = "0";
  getElement("content-grid")._listeners.click({ target: { closest: () => button } });

  assert.match(getElement("modal-tree-content").innerHTML, /Delegated details/);
  assert.equal(getElement("modal-bot-btn").href, "https://t.me/HyperTeamITE_Bot?start=request");
  assert.doesNotMatch(getElement("content-grid").innerHTML, /onclick=/);
});

test("Programming filter and badge use normalized spreadsheet headers", () => {
  const { runtime, getElement } = createRuntime();
  runtime.programming = {
    " File Name ": "Python Fundamentals",
    " Category ": "Programming",
    Path: "Courses/Python",
    _sourceType: "Course",
  };
  runtime.other = {
    "File Name": "Chrome",
    Category: "Browser",
    Path: "Software/Chrome",
    _sourceType: "Software",
  };

  evaluate(runtime, 'allData = [programming, other]; activeType = "Programming"; renderResults()');
  const html = getElement("content-grid").innerHTML;
  assert.match(html, /Python Fundamentals/);
  assert.match(html, /#Programming/);
  assert.doesNotMatch(html, /Chrome/);
});

test("search, filtering, and a mocked catalog refresh remain functional", async () => {
  const fixtureRows = {
    software: [
      {
        " File Name ": "Chrome",
        Path: "Browsers/Chrome",
        Category: "Browser",
        "Telegram Status": "available",
        "Telegram Link": "https://t.me/HyperTeamITE_Bot?start=f_refreshToken",
      },
    ],
    course: [{ "File Name": "JavaScript", Path: "Courses/JS", "Source Type ": "https://youtu.be/js", Category: "Web" }],
  };
  const { runtime, getElement } = createRuntime({
    fetch: async (url) => ({
      ok: true,
      text: async () => (url.includes("gid=291500461") ? "course" : "software"),
    }),
    Papa: {
      parse: (text, options) => options.complete({ data: fixtureRows[text], errors: [] }),
    },
  });

  await evaluate(runtime, "loadData()");
  assert.equal(getElement("totalCount").textContent, 2);
  assert.equal(getElement("softwareCount").textContent, 1);
  assert.equal(getElement("courseCount").textContent, 1);
  assert.match(getElement("content-grid").innerHTML, /f_refreshToken/);

  getElement("searchInput").value = "chrome";
  evaluate(runtime, "renderResults()");
  assert.match(getElement("content-grid").innerHTML, /Chrome/);
  assert.doesNotMatch(getElement("content-grid").innerHTML, /JavaScript/);

  getElement("searchInput").value = "";
  evaluate(runtime, 'activeType = "Course"; renderResults()');
  assert.match(getElement("content-grid").innerHTML, /JavaScript/);
  assert.doesNotMatch(getElement("content-grid").innerHTML, /Chrome/);
});


test("mobile search displays 24 results, loads more, and resets on a new query", () => {
  const { runtime, getElement } = createRuntime({
    window: { addEventListener: () => {}, scrollY: 0, matchMedia: () => ({ matches: true }) },
  });
  runtime.fixture = Array.from({ length: 53 }, (_, i) => ({
    "File Name": "Item " + i,
    Path: "Folder/" + i,
    _sourceType: "Software",
  }));
  evaluate(runtime, "allData = fixture; renderResults()");
  const countCards = () => (getElement("content-grid").innerHTML.match(/class="card-item"/g) || []).length;
  assert.equal(countCards(), 24);
  assert.equal(getElement("resultCount").textContent, "عرض 24 من 53 نتيجة");
  getElement("showMoreResults")._listeners.click();
  assert.equal(countCards(), 48);
  evaluate(runtime, "renderResults()");
  assert.equal(countCards(), 48);
  getElement("showMoreResults")._listeners.click();
  assert.equal(countCards(), 53);
  assert.equal(getElement("showMoreResults").classList.contains("hidden"), true);
  getElement("searchInput").value = "Item 1";
  evaluate(runtime, "renderResults()");
  assert.equal(countCards(), 11);
  getElement("searchInput").value = "";
  evaluate(runtime, "renderResults()");
  assert.equal(countCards(), 24);
});

test("desktop retains its initial 150 results and makes the rest reachable", () => {
  const { runtime, getElement } = createRuntime();
  runtime.fixture = Array.from({ length: 151 }, (_, i) => ({ "File Name": "Item " + i, _sourceType: "Software" }));
  evaluate(runtime, "allData = fixture; renderResults()");
  assert.equal(getElement("resultCount").textContent, "عرض 150 من 151 نتيجة");
  getElement("showMoreResults")._listeners.click();
  assert.equal(getElement("resultCount").textContent, "عرض 151 من 151 نتيجة");
});
