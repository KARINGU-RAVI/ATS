// Helper to generate XPath
function getXPath(element) {
  if (!element) return "";

  // Escape quotes in ID for XPath
  if (element.id) {
    const escapedId = element.id.replace(/'/g, "\\'");
    return `//*[@id='${escapedId}']`;
  }

  const parts = [];
  let current = element;

  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let index = 1;
    let sibling = current.previousElementSibling;

    // Count only same-tag siblings for accurate indexing
    while (sibling) {
      if (sibling.nodeName === current.nodeName) {
        index++;
      }
      sibling = sibling.previousElementSibling;
    }

    const tagName = current.nodeName.toLowerCase();
    const part = index === 1 ? tagName : `${tagName}[${index}]`;
    parts.unshift(part);
    current = current.parentNode;
  }

  return "/" + parts.join("/");
}

function prepareStep(e, actionType, valueOverride) {
  const cssSelectors = selector(e.target);
  const xpathSelector = getXPath(e.target);
  const seLocators = [];
  if (xpathSelector) {
    seLocators.push({
      type: "XPath",
      value: xpathSelector,
      precedence: 1000,
    });
  }
  cssSelectors.forEach((sel, idx) => {
    seLocators.push({
      type: "CssSelector_Attribute",
      value: sel,
      precedence: 1001 + idx,
    });
  });
  return {
    sessionId: "",
    sessionName: "",
    aUTName: "",
    published: false,
    isVerifiedText: false,
    isVerifiedValue: false,
    isVerifiedElement: false,
    isExtractText: false,
    isVerifiedImage: false,
    oid: 0,
    sequenceNumber: 1, // You may want to increment this elsewhere
    action: actionType,
    actionType: actionType === "click" ? 0 : 1,
    field: {
      id: e.target.id || "",
      tagName: e.target.tagName || "",
      nodeName: e.target.nodeName || "",
      nodeValue: e.target.nodeValue || "",
      className: e.target.className || "",
      textContent: e.target.textContent || "",
      data:
        valueOverride ??
        (e.target.contentEditable === "true"
          ? e.target.textContent
          : e.target.value) ??
        "",
      type: e.target.type || "",
      role: e.target.getAttribute?.("role") || "",
      name: e.target.name || "",
      value:
        valueOverride ??
        (e.target.contentEditable === "true"
          ? e.target.textContent
          : e.target.value) ??
        "",
      placeholder: e.target.placeholder || "",
      shadowRoot: !!e.target.shadowRoot,
      labelForElement: getLabel(e.target) || "",
      innerHTML: e.target.innerHTML || "",
      outerHTML: e.target.outerHTML || "",
      parent1OuterHTML: e.target.parentElement?.outerHTML || "",
      parent2OuterHTML: e.target.parentElement?.parentElement?.outerHTML || "",
      parent3OuterHTML:
        e.target.parentElement?.parentElement?.parentElement?.outerHTML || "",
      absoluteXPath: xpathSelector,
      nodeType: e.target.nodeType || 1,
      href: e.target.href || "",
      seLocators: seLocators,
      parentElement: null,
      meaningfulName: getLabel(e.target) || "",
      uuid: crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2),
    },
    screen: {
      url: location.href,
      title: document.title,
      document: "",
    },
    additionalInfo: null,
    actionDescription:
      actionType === "click"
        ? `Clicked: ${
            getLabel(e.target) ||
            e.target.textContent?.trim() ||
            e.target.value ||
            e.target.tagName
          }`
        : `Input on: ${
            getLabel(e.target) || e.target.name || e.target.tagName
          }`,
  };
}
// Generate advanced XPath selectors for anchor elements and their descendants
function generateAdvancedXPaths(el) {
  const xpaths = [];
  // Find nearest <a> ancestor
  let anchor = el.closest("a");
  if (!anchor) return xpaths;
  // 9. XPath Using href
  if (anchor.hasAttribute("href")) {
    xpaths.push(`//a[@href="${anchor.getAttribute("href")}"]`);
  }
  // 10. XPath Using Exact Class
  if (anchor.className && typeof anchor.className === "string") {
    xpaths.push(`//a[@class="${anchor.className.trim()}"]`);
  }
  // 11. XPath Using contains(class)
  if (anchor.className) {
    const classes = anchor.className.trim().split(/\s+/);
    classes.forEach((cls) => {
      xpaths.push(`//a[contains(@class,"${cls}")]`);
    });
    // 12. XPath Using Multiple Classes
    if (classes.length > 1) {
      const cond = classes
        .map((cls) => `contains(@class,"${cls}")`)
        .join(" and ");
      xpaths.push(`//a[${cond}]`);
    }
  }
  // 13. XPath Using AND Condition (id + class)
  if (anchor.id && anchor.className) {
    const firstClass = anchor.className.trim().split(/\s+/)[0];
    xpaths.push(`//a[@id="${anchor.id}" and contains(@class,"${firstClass}")]`);
  }
  // 14. XPath Using OR Condition (id or class)
  if (anchor.id && anchor.className) {
    const firstClass = anchor.className.trim().split(/\s+/)[0];
    xpaths.push(`//a[@id="${anchor.id}" or contains(@class,"${firstClass}")]`);
  }
  // 15. XPath Using starts-with
  if (anchor.className) {
    const firstClass = anchor.className.trim().split(/\s+/)[0];
    xpaths.push(`//a[starts-with(@class,"${firstClass}")]`);
  }
  // 16. XPath Using ends-with (XPath 2.0)
  if (anchor.className) {
    const classes = anchor.className.trim().split(/\s+/);
    const lastClass = classes[classes.length - 1];
    xpaths.push(`//a[ends-with(@class,"${lastClass}")]`);
  }
  // 17. XPath Using Visible Text
  const span = anchor.querySelector("span");
  if (span && span.textContent) {
    xpaths.push(`//a[.//span[text()="${span.textContent.trim()}"]]`);
    // 18. XPath Using contains Text
    const firstWord = span.textContent.trim().split(/\s+/)[0];
    xpaths.push(`//a[.//span[contains(text(),"${firstWord}")]]`);
    // 19. XPath Using normalize-space
    xpaths.push(
      `//a[.//span[normalize-space(text())="${span.textContent.trim()}"]]`
    );
    // 20. XPath Using Descendant
    xpaths.push(`//a[descendant::span[text()="${span.textContent.trim()}"]]`);
    // 21. XPath Using Ancestor
    xpaths.push(`//span[text()="${span.textContent.trim()}"]/ancestor::a`);
    // 22. XPath Using Parent
    xpaths.push(
      `//span[text()="${span.textContent.trim()}"]/parent::span/parent::a`
    );
  }
  // 23/24. Sibling XPaths (if overlays present)
  const overlays = anchor.querySelectorAll("span");
  if (overlays.length >= 2) {
    xpaths.push(
      `//span[@class="tf-overlay s1"]/following-sibling::span[@class="tf-overlay s2"]/parent::a`
    );
    xpaths.push(
      `//span[@class="tf-overlay s2"]/preceding-sibling::span/parent::a`
    );
  }
  return xpaths;
}

// Generate advanced CSS selectors for anchor elements
function generateAdvancedCSS(el) {
  const css = [];
  let anchor = el.closest("a");
  if (!anchor) return css;
  // 27. CSS Using ID
  if (anchor.id) css.push(`#${anchor.id}`);
  // 28. CSS Using Name
  if (anchor.name) css.push(`a[name="${anchor.name}"]`);
  // 29. CSS Using Attribute
  if (anchor.hasAttribute("href"))
    css.push(`a[href="${anchor.getAttribute("href")}"]`);
  // 30. CSS Using Single Class
  if (anchor.className) {
    const classes = anchor.className.trim().split(/\s+/);
    classes.forEach((cls) => css.push(`a.${cls}`));
    // 31. CSS Using Multiple Classes
    if (classes.length > 1) css.push(`a.${classes.join(".")}`);
    // 32. CSS Partial Class
    css.push(`a[class*="tf-btn"]`);
    // 33. CSS Starts-with Class
    css.push(`a[class^="tf-btn"]`);
    // 34. CSS Ends-with Class
    css.push(`a[class$="type-2"]`);
    // 35. CSS Attribute + Class
    if (anchor.id) css.push(`a#${anchor.id}.${classes.join(".")}`);
  }
  // 36. CSS Descendant
  css.push("a span span");
  // 37. CSS Child Selector
  css.push("a > span.btn-text > span");
  return css;
}
// Generate XPath for an element
function getXPath(element) {
  if (!element) return "";
  if (element.id) {
    return `//*[@id='${element.id}']`;
  }
  const parts = [];
  while (element && element.nodeType === 1) {
    let index = 1;
    let sibling = element.previousSibling;
    while (sibling) {
      if (sibling.nodeType === 1 && sibling.nodeName === element.nodeName) {
        index++;
      }
      sibling = sibling.previousSibling;
    }
    const tagName = element.nodeName.toLowerCase();
    const part = `${tagName}[${index}]`;
    parts.unshift(part);
    element = element.parentNode;
  }
  return "/" + parts.join("/");
}

// Collect XPath selectors for meaningful ancestors
function collectAncestorXPaths(el, maxDepth = 5) {
  const ancestorXPaths = [];
  let current = el.parentElement;
  let depth = 0;
  while (current && depth < maxDepth) {
    // Only add if ancestor has id, class, data-testid, name, or aria-label
    if (
      current.id ||
      current.className ||
      current.dataset?.testid ||
      current.name ||
      current.getAttribute("aria-label")
    ) {
      ancestorXPaths.push(getXPath(current));
    }
    current = current.parentElement;
    depth++;
  }
  return ancestorXPaths;
}
// Collect selectors for meaningful ancestors (id, class, data-testid, name, aria-label, etc.)
function collectAncestorSelectors(el, maxDepth = 5) {
  const ancestorSelectors = [];
  let current = el.parentElement;
  let depth = 0;
  while (current && depth < maxDepth) {
    const selectors = [];
    if (current.dataset?.testid) {
      selectors.push(`[data-testid="${current.dataset.testid}"]`);
    }
    if (current.id) {
      selectors.push(`#${current.id}`);
    }
    if (current.name) {
      selectors.push(
        `${current.tagName.toLowerCase()}[name="${current.name}"]`
      );
    }
    const aria = current.getAttribute("aria-label");
    if (aria) {
      selectors.push(`${current.tagName.toLowerCase()}[aria-label="${aria}"]`);
    }
    if (current.className && typeof current.className === "string") {
      const classSelector = current.className
        .split(" ")
        .filter(Boolean)
        .map((cls) => `.${cls}`)
        .join("");
      if (classSelector)
        selectors.push(`${current.tagName.toLowerCase()}${classSelector}`);
    }
    if (selectors.length > 0) {
      ancestorSelectors.push(...selectors);
    }
    current = current.parentElement;
    depth++;
  }
  return ancestorSelectors;
}
const { ipcRenderer } = require("electron");

let recording = false;
const lastValues = new Map();
// Suppress events that fire right at start/stop boundaries
let suppressUntilTS = 0;

ipcRenderer.on("start-recording", () => {
  // Clear any stale pre-start values and open the recording window
  lastValues.clear();
  recording = true;
  // Small grace period to ignore immediate residual events
  suppressUntilTS =
    (typeof performance !== "undefined" ? performance.now() : Date.now()) + 200;
});

ipcRenderer.on("stop-recording", () => {
  // Record any pending input values before stopping
  for (const [target, value] of lastValues) {
    if (value !== undefined) {
      const actionObj = prepareStep({ target }, "input", value);
      ipcRenderer.send("record-step", actionObj);
    }
  }
  // Immediately stop recording and clear any pending tracked values
  recording = false;
  lastValues.clear();
  // Suppress trailing events (e.g., blur/click that fire as stop is triggered)
  suppressUntilTS =
    (typeof performance !== "undefined" ? performance.now() : Date.now()) + 200;
});

// Pause behaves like stop on the recorder side but without any saving behavior in main
ipcRenderer.on("pause-recording", () => {
  // Record any pending input values before pausing
  for (const [target, value] of lastValues) {
    if (value !== undefined) {
      const actionObj = prepareStep({ target }, "input", value);
      ipcRenderer.send("record-step", actionObj);
    }
  }
  recording = false;
  lastValues.clear();
  suppressUntilTS =
    (typeof performance !== "undefined" ? performance.now() : Date.now()) + 200;
});

// Resume behaves like start on the recorder side
ipcRenderer.on("resume-recording", () => {
  lastValues.clear();
  recording = true;
  suppressUntilTS =
    (typeof performance !== "undefined" ? performance.now() : Date.now()) + 200;
});

function getLabel(el) {
  if (!el || !(el instanceof Element)) return null;

  // 1. <label for="id">
  if (el.id) {
    const label = document.querySelector(`label[for="${el.id}"]`);
    if (label) return label.innerText.trim();
  }

  // 2. wrapped <label>
  const parentLabel = el.closest("label");
  if (parentLabel) return parentLabel.innerText.trim();

  // 3. aria-label
  const aria = el.getAttribute("aria-label");
  if (aria) return aria.trim();

  // 4. placeholder
  if (el.placeholder) return el.placeholder.trim();

  // 5. name attribute (last fallback)
  if (el.name) return el.name;

  return null;
}

function selector(el) {
  const selectors = [];
  // 1. data-testid (BEST)
  if (el.dataset?.testid) {
    selectors.push(`[data-testid="${el.dataset.testid}"]`);
  }
  // 2. id
  if (el.id) {
    selectors.push(`#${el.id}`);
  }
  // 3. name
  if (el.name) {
    selectors.push(`${el.tagName.toLowerCase()}[name="${el.name}"]`);
  }
  // 4. aria-label
  const aria = el.getAttribute("aria-label");
  if (aria) {
    selectors.push(`${el.tagName.toLowerCase()}[aria-label="${aria}"]`);
  }
  // 5. aria-describedby
  const ariaDescribedBy = el.getAttribute("aria-describedby");
  if (ariaDescribedBy) {
    selectors.push(
      `${el.tagName.toLowerCase()}[aria-describedby="${ariaDescribedBy}"]`
    );
  }
  // 6. aria-labelledby
  const ariaLabelledBy = el.getAttribute("aria-labelledby");
  if (ariaLabelledBy) {
    selectors.push(
      `${el.tagName.toLowerCase()}[aria-labelledby="${ariaLabelledBy}"]`
    );
  }
  // 7. placeholder
  if (el.placeholder) {
    selectors.push(
      `${el.tagName.toLowerCase()}[placeholder="${el.placeholder}"]`
    );
  }
  // 5. class
  if (el.className && typeof el.className === "string") {
    const classSelector = el.className
      .split(" ")
      .filter(Boolean)
      .map((cls) => `.${cls}`)
      .join("");
    if (classSelector)
      selectors.push(`${el.tagName.toLowerCase()}${classSelector}`);
  }
  // 6. text-based selector (for buttons/links)
  if (
    (el.tagName === "BUTTON" || el.tagName === "A" || el.onclick) &&
    el.innerText &&
    el.innerText.trim().length < 40
  ) {
    selectors.push(
      `${el.tagName.toLowerCase()}:has-text("${el.innerText.trim()}")`
    );
  }
  // 7. fallback – CSS path
  selectors.push(cssPath(el));
  // Deduplicate while preserving order
  return selectors.filter((sel, idx) => sel && selectors.indexOf(sel) === idx);
}

function cssPath(el) {
  if (!(el instanceof Element)) return "";
  const path = [];
  while (el.nodeType === Node.ELEMENT_NODE) {
    let selector = el.nodeName.toLowerCase();
    if (el.id) {
      selector += `#${el.id}`;
      path.unshift(selector);
      break;
    } else {
      let sib = el,
        nth = 1;
      while ((sib = sib.previousElementSibling)) nth++;
      selector += `:nth-child(${nth})`;
    }
    path.unshift(selector);
    el = el.parentNode;
  }
  return path.join(" > ");
}

// CLICK
let navigating = false;

window.addEventListener("beforeunload", () => {
  navigating = true;
});

document.addEventListener(
  "click",
  (e) => {
    const nowTS =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!recording || navigating || nowTS < suppressUntilTS) return;

    // Build detailed action object for click
    const actionObj = prepareStep(e, "click");
    ipcRenderer.send("record-step", actionObj);
  },
  true
);

window.addEventListener("load", () => {
  navigating = false;
});

// TRACK VALUE (but do NOT record yet)
document.addEventListener(
  "input",
  (e) => {
    const nowTS =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!recording || nowTS < suppressUntilTS) return;
    const value = getInputValue(e.target);
    lastValues.set(e.target, value);
  },
  true
);

// RECORD FINAL VALUE ON CHANGE (for selects and inputs that change and lose focus)
document.addEventListener(
  "change",
  (e) => {
    const nowTS =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!recording || nowTS < suppressUntilTS) return;

    const value = getInputValue(e.target);
    if (value === undefined) return; // Only skip if undefined

    const actionObj = prepareStep(e, "input", value);
    ipcRenderer.send("record-step", actionObj);

    // Remove from lastValues to avoid duplicate on blur
    lastValues.delete(e.target);
  },
  true
);

// RECORD FINAL VALUE ON BLUR
document.addEventListener(
  "blur",
  (e) => {
    const nowTS =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!recording || nowTS < suppressUntilTS) return;

    const value = lastValues.get(e.target);
    if (value === undefined) return;

    const actionObj = prepareStep(e, "input", value);
    ipcRenderer.send("record-step", actionObj);

    lastValues.delete(e.target);
  },
  true
);

function getInputValue(el) {
  if (el.contentEditable === "true") {
    return el.textContent;
  }
  if (el.type === "checkbox" || el.type === "radio") {
    return el.checked;
  }
  return el.value;
}
