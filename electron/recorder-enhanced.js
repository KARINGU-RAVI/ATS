/**
 * Enhanced Recorder for Agent Training Studio
 * Captures ALL web interactions including:
 * - Mouse events (click, dblclick, contextmenu, hover, drag)
 * - All input types (text, date, file, color, range, etc.)
 * - Select dropdowns (native & custom)
 * - Keyboard events
 * - Scroll events
 * - Form submissions
 * - Navigation changes
 * - Shadow DOM elements
 */

// Guard against double injection
if (window.__atsRecorderLoaded) {
  console.log("[Recorder Enhanced] Already loaded, skipping re-injection");
} else {
  window.__atsRecorderLoaded = true;

  // Conditionally load ipcRenderer - only available in same-origin contexts
  let ipcRenderer = null;
  try {
    // Check if we have access to require (Electron context)
    if (typeof require !== "undefined") {
      const electron = require("electron");
      ipcRenderer = electron.ipcRenderer;
    }
  } catch (error) {
    // We're in a cross-origin iframe without Electron API access
    console.log(
      "[Recorder Enhanced] Running in restricted context (cross-origin iframe)",
    );
  }

  // ============================================================================
  // UTILITY FUNCTIONS
  // ============================================================================

  /**
   * Safely stringify a value, preventing serialization errors
   */
  function safeStringify(value) {
    if (value === undefined || value === null) return "";
    try {
      // Convert to string and truncate if too long
      const str = String(value);
      return str.length > 10000 ? str.substring(0, 10000) + "..." : str;
    } catch (error) {
      return "";
    }
  }

  // ============================================================================
  // STATE MANAGEMENT
  // ============================================================================
  let recording = false;
  let paused = false;
  let suppressUntilTS = 0;
  let navigating = false;
  let sequenceNumber = 0;

  // Track events to prevent duplicates from shadow DOM/iframe listeners
  const recentlyRecordedEvents = new WeakMap(); // WeakMap<element, timestamp>
  const EVENT_DEDUP_MS = 100; // Dedup window for rapidly repeated clicks (reduced from 200ms)
  const RECORDED_CLICK_FLAG = "__atsRecordedClick"; // Event-level guard to stop double-handling in capture chain

  // Track elements that just received a click so we can suppress follow-up input events on non-form controls
  const suppressInputsUntil = new WeakMap(); // WeakMap<element, timestamp>

  // Track pending inputs to debounce typing
  const pendingInputs = new Map(); // Map<element, {value, timeoutId}>
  const INPUT_DEBOUNCE_MS = 500;

  // Track last recorded actions to prevent duplicates
  const lastActions = new Map(); // Map<element, {type, value, timestamp}>
  const DUPLICATE_THRESHOLD_MS = 100;

  // Track scroll state
  let lastScrollTime = 0;
  const SCROLL_DEBOUNCE_MS = 200;

  // Track last click to suppress following navigation step (handles both links and buttons that navigate)
  let lastClickTime = 0;
  const CLICK_TO_NAVIGATION_SUPPRESS_MS = 500; // Suppress navigation if click occurred within 500ms

  // Track URL history for navigation recording (attach to window for persistence)
  if (!window.__atsUrlTracker) {
    window.__atsUrlTracker = {
      previousUrl: document.referrer || window.location.href,
      currentUrl: window.location.href,
    };
  }

  // ============================================================================
  // ACTION REGISTRY - Extensible action type system
  // ============================================================================
  const ACTION_TYPES = {
    CLICK: "click",
    DOUBLE_CLICK: "doubleClick",
    RIGHT_CLICK: "rightClick",
    HOVER: "hover",
    INPUT: "input",
    SELECT: "select",
    CHECK: "check",
    RADIO: "radio",
    UPLOAD: "upload",
    DATE: "date",
    COLOR: "color",
    RANGE: "range",
    DRAG_START: "dragStart",
    DRAG_END: "dragEnd",
    SCROLL: "scroll",
    KEYPRESS: "keypress",
    SUBMIT: "submit",
    NAVIGATE: "navigate",
    TAB_SWITCH: "tabSwitch",
    MODAL_OPEN: "modalOpen",
    MODAL_CLOSE: "modalClose",
  };

  // ============================================================================
  // IPC EVENT HANDLERS
  // ============================================================================

  // Listen for messages from child iframes (only in main frame)
  if (window.self === window.top && ipcRenderer) {
    window.addEventListener("message", (event) => {
      // Check if this is a recorder step from a child iframe
      if (event.data && event.data.type === "ats-recorder-step") {
        console.log(
          "[Recorder Enhanced] Received step from iframe:",
          event.data.iframeUrl,
          event.data.step.action,
        );
        // Forward the step to the main process via IPC
        try {
          ipcRenderer.send("record-step", event.data.step);
          console.log(
            "[Recorder Enhanced] Forwarded iframe step to main process",
          );
        } catch (error) {
          console.error(
            "[Recorder Enhanced] Failed to forward iframe step:",
            error,
          );
        }
      }
    });
    console.log(
      "[Recorder Enhanced] Main frame: listening for iframe messages",
    );
  } else {
    // We're in an iframe - listen for control messages from parent
    window.addEventListener("message", (event) => {
      if (!event.data || !event.data.type) return;

      if (event.data.type === "ats-recorder-start-recording") {
        console.log("[Recorder Enhanced] Iframe received start-recording");
        pendingInputs.clear();
        lastActions.clear();
        recording = true;
        paused = false;
        sequenceNumber = 0;
        suppressUntilTS = performance.now() + 200;

        scanAndAttachToShadowAndIframes();
        watchForDynamicShadowAndIframes();
      } else if (event.data.type === "ats-recorder-stop-recording") {
        console.log("[Recorder Enhanced] Iframe received stop-recording");
        flushPendingInputs();
        recording = false;
        paused = false;
        suppressUntilTS = performance.now() + 200;
      } else if (event.data.type === "ats-recorder-pause-recording") {
        console.log("[Recorder Enhanced] Iframe received pause-recording");
        flushPendingInputs();
        recording = false;
        paused = true;
        suppressUntilTS = performance.now() + 200;
      } else if (event.data.type === "ats-recorder-resume-recording") {
        console.log("[Recorder Enhanced] Iframe received resume-recording");
        pendingInputs.clear();
        recording = true;
        paused = false;
        suppressUntilTS = performance.now() + 200;
      }
    });
    console.log(
      "[Recorder Enhanced] Iframe: listening for parent control messages",
    );
  }

  // Only register IPC listeners if ipcRenderer is available (main frame with Electron API)
  if (ipcRenderer) {
    ipcRenderer.on("start-recording", () => {
      console.log("[Recorder Enhanced] Received start-recording event");
      pendingInputs.clear();
      lastActions.clear();
      recording = true;
      paused = false;
      sequenceNumber = 0;
      suppressUntilTS = performance.now() + 200;

      // Scan for shadow DOM and iframes when recording starts
      console.log("[Recorder Enhanced] Scanning for shadow DOM and iframes");
      scanAndAttachToShadowAndIframes();
      watchForDynamicShadowAndIframes();

      console.log("[Recorder Enhanced] Recording started, state:", {
        recording,
        paused,
        suppressUntilTS,
      });

      // Broadcast start recording to all iframes
      broadcastToIframes("start-recording");
    });

    ipcRenderer.on("stop-recording", () => {
      flushPendingInputs();
      recording = false;
      paused = false;
      suppressUntilTS = performance.now() + 200;
      console.log("[Recorder] Stopped recording");

      // Broadcast stop recording to all iframes
      broadcastToIframes("stop-recording");
    });

    ipcRenderer.on("pause-recording", () => {
      flushPendingInputs();
      recording = false;
      paused = true;
      suppressUntilTS = performance.now() + 200;
      console.log("[Recorder] Paused recording");

      // Broadcast pause recording to all iframes
      broadcastToIframes("pause-recording");
    });

    ipcRenderer.on("resume-recording", () => {
      pendingInputs.clear();
      recording = true;
      paused = false;
      suppressUntilTS = performance.now() + 200;
      console.log("[Recorder] Resumed recording");

      // Broadcast resume recording to all iframes
      broadcastToIframes("resume-recording");
    });
  }

  // ============================================================================
  // UTILITY FUNCTIONS
  // ============================================================================

  /**
   * Broadcast a message to all accessible iframes
   * Only works from the main frame
   */
  function broadcastToIframes(eventType, data = {}) {
    if (window.self !== window.top) {
      // We're in an iframe, can't broadcast
      return;
    }

    try {
      const iframes = document.querySelectorAll("iframe");
      console.log(
        `[Recorder Enhanced] Broadcasting ${eventType} to ${iframes.length} iframes`,
      );

      for (const iframe of iframes) {
        try {
          if (iframe.contentWindow) {
            iframe.contentWindow.postMessage(
              {
                type: `ats-recorder-${eventType}`,
                data: data,
              },
              "*",
            );
          }
        } catch (e) {
          // Cross-origin or inaccessible iframe
          console.log(
            `[Recorder Enhanced] Could not post message to iframe:`,
            e.message,
          );
        }
      }
    } catch (error) {
      console.warn(
        `[Recorder Enhanced] Failed to broadcast to iframes:`,
        error,
      );
    }
  }

  // ============================================================================
  // PLATFORM DETECTION
  // ============================================================================

  let lastDetectedPlatform = null;

  /**
   * Detect platform type: Salesforce, Dynamics 365, or Generic
   */
  function detectPlatformType() {
    const host = (location.hostname || "").toLowerCase();

    // Check for Salesforce
    const isSalesforceHost =
      host.endsWith(".salesforce.com") ||
      host.endsWith(".lightning.force.com") ||
      host.endsWith(".my.salesforce.com");

    const hasSalesforceDom =
      !!document.querySelector(
        "[data-aura-class],[data-aura-rendered-by],[data-sfdc]",
      ) ||
      !!document.querySelector("script[src*='lightning'],script[src*='aura']");

    if (isSalesforceHost || hasSalesforceDom) {
      return "salesforce";
    }

    // Check for Dynamics 365
    const isD365Host =
      host.endsWith(".crm.dynamics.com") ||
      host.endsWith(".dynamics.com") ||
      host.endsWith(".powerplatform.com");

    const hasD365Dom =
      typeof window.Xrm !== "undefined" ||
      !!document.querySelector("[data-automation-id],[data-id]");

    if (isD365Host || hasD365Dom) {
      return "d365";
    }

    return "generic";
  }

  /**
   * Emit platform detection via IPC (only in main frame with ipcRenderer)
   */
  function emitPlatformType() {
    if (!ipcRenderer || window.self !== window.top) {
      return; // Only emit from main frame with Electron access
    }

    const platform = detectPlatformType();

    // Only emit if platform changed to avoid spam
    if (platform !== lastDetectedPlatform) {
      lastDetectedPlatform = platform;
      try {
        ipcRenderer.send("platform-detected", {
          platform: platform,
          url: window.location.href,
          host: window.location.hostname,
          timestamp: Date.now(),
        });
        console.log(
          "[Recorder Enhanced] Emitted platform detection:",
          platform,
        );
      } catch (error) {
        console.warn(
          "[Recorder Enhanced] Failed to emit platform detection:",
          error,
        );
      }
    }
  }

  /**
   * Check if we should record this event
   */
  function shouldRecord(nowTS = performance.now(), options = {}) {
    const ignoreNavigating = Boolean(options.ignoreNavigating);
    return (
      recording && nowTS >= suppressUntilTS && (ignoreNavigating || !navigating)
    );
  }

  /**
   * Get the real event target (first in composed path) to avoid retargeting issues
   */
  function getActualTarget(event) {
    if (!event) return null;
    const path = event.composedPath?.();
    if (path && path.length) return path[0];
    return event.target || null;
  }

  /**
   * Check if this action is a duplicate of the last one
   */
  function isDuplicate(element, actionType, value) {
    const last = lastActions.get(element);
    if (!last) return false;

    const now = performance.now();
    if (
      last.type === actionType &&
      last.value === value &&
      now - last.timestamp < DUPLICATE_THRESHOLD_MS
    ) {
      return true;
    }
    return false;
  }

  /**
   * Record the last action to prevent duplicates
   */
  function trackAction(element, actionType, value) {
    lastActions.set(element, {
      type: actionType,
      value,
      timestamp: performance.now(),
    });
  }

  /**
   * Flush all pending debounced inputs
   */
  function flushPendingInputs() {
    for (const [element, data] of pendingInputs.entries()) {
      if (data.timeoutId) clearTimeout(data.timeoutId);
      recordInput(element, data.value);
    }
    pendingInputs.clear();
  }

  /**
   * Get label for an element
   */
  /**
   * Find the closest clickable ancestor (button, link, role="button", etc.)
   * Returns the closest interactive element or the original element if not found
   */
  function findClickableAncestor(el) {
    if (!el || !(el instanceof Element)) return el;

    // Check if element itself is already clickable
    const isClickable = (elem) => {
      const tagName = elem.tagName?.toUpperCase();
      if (
        tagName === "BUTTON" ||
        tagName === "A" ||
        tagName === "INPUT" ||
        tagName === "SELECT"
      ) {
        return true;
      }
      if (
        elem.getAttribute("role") === "button" ||
        elem.getAttribute("role") === "link"
      ) {
        return true;
      }
      // Check if has click handler or onclick
      if (elem.onclick || elem.__vue__?.handlers?.click) {
        return true;
      }
      return false;
    };

    if (isClickable(el)) {
      return el;
    }

    // Traverse up to find clickable parent (stop at reasonable depth of 10 to avoid performance issues)
    let current = el.parentElement;
    let depth = 0;
    while (current && depth < 10) {
      if (isClickable(current)) {
        return current;
      }
      current = current.parentElement;
      depth++;
    }

    return el; // Return original element if no clickable ancestor found
  }

  /**
   * Extract meaningful text from an element and its children
   */
  function extractElementText(el) {
    if (!el) return null;

    // For elements with text content, extract meaningful text
    // (filtering out empty overlay/decoration spans)
    let text = null;

    // Walk through the element to find non-empty text nodes
    const walker = document.createTreeWalker(
      el,
      NodeFilter.SHOW_TEXT,
      null,
      false,
    );

    let node;
    const textCollector = [];
    while ((node = walker.nextNode())) {
      const trimmed = node.textContent.trim();
      if (trimmed && !trimmed.match(/^\s*$/)) {
        textCollector.push(trimmed);
      }
    }

    if (textCollector.length > 0) {
      text = textCollector.join(" ").trim();
      // Limit to reasonable length
      return text.length > 100 ? text.substring(0, 100) + "..." : text;
    }

    return null;
  }

  function getLabel(el) {
    if (!el || !(el instanceof Element)) return null;

    // 1. <label for="id">
    if (el.id) {
      const label = document.querySelector(`label[for="${el.id}"]`);
      if (label) return label.innerText.trim();
    }

    // 2. Wrapped <label>
    const parentLabel = el.closest("label");
    if (parentLabel) return parentLabel.innerText.trim();

    // 3. aria-label
    const aria = el.getAttribute("aria-label");
    if (aria) return aria.trim();

    // 4. aria-labelledby
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const labelEl = document.getElementById(labelledBy);
      if (labelEl) return labelEl.innerText.trim();
    }

    // 5. placeholder
    if (el.placeholder) return el.placeholder.trim();

    // 6. name attribute
    if (el.name) return el.name;

    // 7. title attribute
    if (el.title) return el.title.trim();

    // 8. Extract text content from element (for buttons, links, etc.)
    // This helps capture text from nested elements like "Discover Agents"
    const extractedText = extractElementText(el);
    if (extractedText) return extractedText;

    return null;
  }

  /**
   * Generate CSS selector for an element (returns array for compatibility)
   */
  function getSelector(el) {
    if (!el || !(el instanceof Element)) return [];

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
        `${el.tagName.toLowerCase()}[aria-describedby="${ariaDescribedBy}"]`,
      );
    }

    // 6. aria-labelledby
    const ariaLabelledBy = el.getAttribute("aria-labelledby");
    if (ariaLabelledBy) {
      selectors.push(
        `${el.tagName.toLowerCase()}[aria-labelledby="${ariaLabelledBy}"]`,
      );
    }

    // 7. placeholder
    if (el.placeholder) {
      selectors.push(
        `${el.tagName.toLowerCase()}[placeholder="${el.placeholder}"]`,
      );
    }

    // 8. class-based selector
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
      (el.tagName === "BUTTON" || el.tagName === "A") &&
      el.innerText &&
      el.innerText.trim().length < 40
    ) {
      selectors.push(
        `${el.tagName.toLowerCase()}:has-text("${el.innerText.trim()}")`,
      );
    }

    // 7. Fallback - CSS path
    selectors.push(getCssPath(el));

    // Deduplicate while preserving order
    return selectors.filter(
      (sel, idx) => sel && selectors.indexOf(sel) === idx,
    );
  }

  /**
   * Generate CSS path for element (supports shadow DOM)
   */
  function getCssPath(el) {
    if (!(el instanceof Element)) return "";
    const path = [];
    let currentEl = el;

    while (currentEl && currentEl.nodeType === Node.ELEMENT_NODE) {
      let selector = currentEl.nodeName.toLowerCase();

      if (currentEl.id) {
        selector += `#${currentEl.id}`;
        path.unshift(selector);
        break;
      }

      // Handle shadow DOM: if parent is ShadowRoot, get the host element
      let parent = currentEl.parentNode;
      if (parent instanceof ShadowRoot) {
        const hostElement = parent.host;
        // Add a notation to indicate this is inside a shadow root
        selector = `${hostElement.tagName.toLowerCase()}(shadow) ${selector}`;
        currentEl = hostElement;
        parent = hostElement.parentNode;
      } else {
        // Count siblings in normal DOM
        let sib = currentEl.previousElementSibling;
        let nth = 1;
        while (sib) {
          nth++;
          sib = sib.previousElementSibling;
        }
        if (nth > 1) {
          selector += `:nth-child(${nth})`;
        }
        currentEl = parent;
      }

      path.unshift(selector);
    }

    return path.join(" > ");
  }

  /**
   * Generate XPath for element
   */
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

  /**
   * Get input value based on element type
   */
  function getInputValue(el) {
    if (!el) return undefined;

    // ContentEditable
    if (el.contentEditable === "true") {
      return el.textContent || el.innerText;
    }

    // Checkbox
    if (el.type === "checkbox") {
      return el.checked;
    }

    // Radio
    if (el.type === "radio") {
      return el.checked;
    }

    // File
    if (el.type === "file") {
      return el.files && el.files.length > 0
        ? Array.from(el.files).map((f) => f.name)
        : [];
    }

    // Select (single or multiple)
    if (el.tagName === "SELECT") {
      if (el.multiple) {
        return Array.from(el.selectedOptions).map((opt) => opt.text);
      }
      // Return the text of the selected option, not the value
      const selectedOption = el.options[el.selectedIndex];
      return selectedOption ? selectedOption.text : el.value;
    }

    // Date/Time inputs
    if (
      [
        "date",
        "datetime-local",
        "time",
        "month",
        "week",
        "color",
        "range",
      ].includes(el.type)
    ) {
      return el.value;
    }

    // Default: value property
    return el.value;
  }

  /**
   * Detect if element is inside shadow DOM
   */
  function isInShadowDOM(el) {
    let parent = el.parentNode;
    while (parent) {
      if (parent instanceof ShadowRoot) return true;
      parent = parent.parentNode;
    }
    return false;
  }

  /**
   * Get the iframe selector path if element is inside an iframe
   */
  function getIFramePath(element) {
    const iframePath = [];
    let currentEl = element;
    let currentDoc = element.ownerDocument;

    // Walk up the tree to find all containing iframes
    while (currentDoc !== document) {
      // Find the iframe that contains this document
      let foundIframe = null;

      // Search for iframe in the main document that has this contentDocument
      for (const iframe of document.querySelectorAll("iframe")) {
        try {
          if (iframe.contentDocument === currentDoc) {
            foundIframe = iframe;
            break;
          }
        } catch (e) {
          // Cross-origin iframe, ignore
        }
      }

      if (!foundIframe) break;

      // Get selector for this iframe
      const iframeSelectors = getSelector(foundIframe);
      if (iframeSelectors.length > 0) {
        iframePath.unshift(iframeSelectors[0]); // Use first (best) selector
      }

      currentDoc = foundIframe.ownerDocument;
    }

    return iframePath.length > 0 ? iframePath : null;
  }

  /**
   * Create normalized step object matching the original format
   */
  function createStep(element, actionType, value = undefined, extraData = {}) {
    sequenceNumber++;

    const cssSelectors = getSelector(element);
    const xpathSelector = getXPath(element);
    const iframePath = getIFramePath(element);

    // Force selects to be recorded as select actions even if triggered by click
    const isSelectTag = element?.tagName?.toUpperCase?.() === "SELECT";
    const resolvedAction = isSelectTag ? ACTION_TYPES.SELECT : actionType;

    // Create seLocators array for compatibility; prefer XPath first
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

    const finalValue = value !== undefined ? value : getInputValue(element);

    // Check if element is SVG to handle special properties
    const isSVG = element instanceof SVGElement;
    const className = isSVG
      ? element.getAttribute("class") || ""
      : element.className || "";

    const step = {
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
      sequenceNumber,
      action: resolvedAction,
      actionType: getActionTypeCode(resolvedAction),
      field: {
        id: element.id || "",
        tagName: element.tagName || "",
        nodeName: element.nodeName || "",
        nodeValue: element.nodeValue || "",
        className: className,
        textContent: safeStringify(element.textContent?.substring(0, 100)),
        data:
          finalValue !== undefined
            ? String(finalValue)
            : safeStringify(element.innerHTML),
        type: element.type || "",
        role: element.getAttribute?.("role") || "",
        name: element.name || "",
        value:
          finalValue !== undefined
            ? finalValue
            : safeStringify(element.innerHTML),
        placeholder: element.placeholder || "",
        shadowRoot: isInShadowDOM(element),
        labelForElement: getLabel(element) || "",
        innerHTML: safeStringify(element.innerHTML),
        outerHTML: safeStringify(element.outerHTML),
        parent1OuterHTML: "",
        parent2OuterHTML: "",
        parent3OuterHTML: "",
        absoluteXPath: xpathSelector,
        nodeType: element.nodeType || 1,
        href: safeStringify(element.href),
        seLocators: seLocators,
        parentElement: null,
        meaningfulName:
          getLabel(element) ||
          element.name ||
          element.id ||
          safeStringify(element.innerHTML),
        uuid: crypto.randomUUID
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2),
        iframePath: iframePath, // Store iframe path for playback
      },
      screen: {
        url: window.location.href,
        title: document.title,
        document: "",
      },
      additionalInfo: null,
      actionDescription: getActionDescription(
        resolvedAction,
        element,
        finalValue,
      ),
    };
    console.log(`[Recorder Enhanced] Created step:`, step.action);
    console.log(
      `[Recorder Enhanced] Step details:`,
      JSON.stringify(step, null, 2),
    );
    return step;
  }

  /**
   * Get action type code for legacy compatibility
   */
  function getActionTypeCode(actionType) {
    const codes = {
      click: 0,
      input: 1,
      select: 3,
      check: 1,
      radio: 1,
      upload: 1,
      submit: 2,
      navigate: 3,
    };
    return codes[actionType] || 0;
  }

  /**
   * Get human-readable action description
   */
  function getActionDescription(actionType, element, value) {
    const label = getLabel(element) || element.name || element.tagName;

    // For SELECT elements, clean up the name/label for better display
    let displayLabel = label;
    if (actionType === ACTION_TYPES.SELECT && element.name) {
      // Clean up names like "40cc__type" -> "Card Type"
      // Remove number prefixes and convert underscores to spaces
      displayLabel = element.name
        .replace(/^\d+/, "") // Remove leading numbers
        .replace(/__/g, " ") // Replace double underscores with space
        .replace(/_/g, " ") // Replace single underscores with space
        .trim();
    }

    switch (actionType) {
      case ACTION_TYPES.CLICK:
        return `Clicked: ${label}`;
      case ACTION_TYPES.DOUBLE_CLICK:
        return `Double-clicked: ${label}`;
      case ACTION_TYPES.RIGHT_CLICK:
        return `Right-clicked: ${label}`;
      case ACTION_TYPES.INPUT:
        return `Entered "${value}" in ${label}`;
      case ACTION_TYPES.SELECT:
        return `Select ${displayLabel}: ${value}`;
      case ACTION_TYPES.CHECK:
        return value ? `Checked ${label}` : `Unchecked ${label}`;
      case ACTION_TYPES.RADIO:
        return `Selected ${label}`;
      case ACTION_TYPES.UPLOAD:
        return `Uploaded file to ${label}: ${
          Array.isArray(value) ? value.join(", ") : value
        }`;
      case ACTION_TYPES.SCROLL:
        return `Scrolled to ${value}`;
      case ACTION_TYPES.SUBMIT:
        return `Submitted form`;
      case ACTION_TYPES.NAVIGATE:
        return `Navigated to ${value}`;
      default:
        return `${actionType} on ${label}`;
    }
  }

  /**
   * Send step to main process
   * Handles both main frame (direct IPC) and iframe contexts (postMessage to parent)
   */
  function sendStep(step) {
    console.log(
      `[Recorder Enhanced] Sending step to main process:`,
      step.action,
      step,
    );
    try {
      // Check if we're in an iframe
      if (window.self !== window.top) {
        // We're in an iframe - use postMessage to send to parent
        console.log(
          `[Recorder Enhanced] In iframe, using postMessage to parent`,
        );
        window.top.postMessage(
          {
            type: "ats-recorder-step",
            step: step,
            iframeUrl: window.location.href,
          },
          "*",
        );
      } else if (ipcRenderer) {
        // We're in the main frame - use direct IPC
        ipcRenderer.send("record-step", step);
      } else {
        console.warn(`[Recorder Enhanced] Cannot send step - no IPC available`);
      }
      console.log(`[Recorder Enhanced] Step sent successfully`);
    } catch (error) {
      console.error(`[Recorder Enhanced] Failed to send step:`, error);
    }
  }

  // ============================================================================
  // RECORDING FUNCTIONS
  // ============================================================================

  /**
   * Record a click action
   */
  function recordClick(event, actionType = ACTION_TYPES.CLICK) {
    let element = event.target;

    // Find the closest clickable ancestor (button, link, etc.) for more meaningful descriptions
    element = findClickableAncestor(element);

    // Global dedup: skip if same element was just recorded
    const lastTime = recentlyRecordedEvents.get(element);
    if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
      const timeSinceLastClick = performance.now() - lastTime;
      console.warn(
        `[Recorder Enhanced] Click ignored - duplicate within dedup window`,
        {
          element: element.tagName,
          id: element.id,
          className: element.className,
          timeSinceLastClick: timeSinceLastClick.toFixed(2),
          dedup_threshold: EVENT_DEDUP_MS,
        },
      );
      return;
    }

    if (isDuplicate(element, actionType, null)) {
      console.warn(
        `[Recorder Enhanced] Click ignored - duplicate action detected`,
        {
          element: element.tagName,
          id: element.id,
          action: actionType,
        },
      );
      return;
    }

    // Mark this element as recently recorded to prevent duplicate captures
    recentlyRecordedEvents.set(element, performance.now());

    // Check if this is an anchor link click that will cause scrolling
    const anchor = element.closest('a[href^="#"]');
    if (anchor) {
      // Suppress scroll events for the next 1 second (to handle smooth scroll)
      suppressUntilTS = performance.now() + 1000;
    }

    // Track this click to suppress any following navigation step
    // This handles both link clicks and button clicks that trigger navigation
    lastClickTime = performance.now();
    console.log(
      "[Recorder Enhanced] Click recorded - will suppress following navigate step if triggered within window",
      { tagName: element.tagName, href: element.href || "N/A" },
    );

    const step = createStep(element, actionType);
    sendStep(step);
    trackAction(element, actionType, null);

    // For non-form controls, suppress any follow-up input/change/blur noise briefly
    const tagName = element?.tagName?.toUpperCase?.();
    const isFormControl =
      tagName === "INPUT" ||
      tagName === "TEXTAREA" ||
      tagName === "SELECT" ||
      element?.isContentEditable;
    if (!isFormControl) {
      suppressInputsUntil.set(element, performance.now() + 500);
    }
  }

  /**
   * Record an input action with debouncing
   * Only stores pending value, doesn't send until blur or explicit flush
   */
  function recordInputDebounced(element, value) {
    const existing = pendingInputs.get(element);
    if (existing?.timeoutId) {
      clearTimeout(existing.timeoutId);
    }

    // Don't send automatically after debounce - wait for blur
    // Just track that this element has pending changes
    pendingInputs.set(element, { value, timeoutId: null });
  }

  /**
   * Record an input action immediately
   */
  function recordInput(element, value) {
    const tagName = element?.tagName?.toUpperCase?.();
    // Ignore buttons and other non-form controls defensively
    const isFormControl =
      tagName === "INPUT" ||
      tagName === "TEXTAREA" ||
      tagName === "SELECT" ||
      element?.isContentEditable;
    if (!isFormControl || tagName === "BUTTON") return;

    if (isDuplicate(element, ACTION_TYPES.INPUT, value)) return;

    // Mark as recently recorded
    recentlyRecordedEvents.set(element, performance.now());

    const step = createStep(element, ACTION_TYPES.INPUT, value);
    sendStep(step);
    trackAction(element, ACTION_TYPES.INPUT, value);
  }

  /**
   * Record a select/dropdown change
   */
  function recordSelect(element, value) {
    if (isDuplicate(element, ACTION_TYPES.SELECT, value)) return;

    // Mark as recently recorded
    recentlyRecordedEvents.set(element, performance.now());

    const step = createStep(element, ACTION_TYPES.SELECT, value);
    sendStep(step);
    trackAction(element, ACTION_TYPES.SELECT, value);
  }

  /**
   * Record checkbox/radio change
   */
  function recordCheckRadio(element) {
    const actionType =
      element.type === "checkbox" ? ACTION_TYPES.CHECK : ACTION_TYPES.RADIO;
    const value = element.checked;

    if (isDuplicate(element, actionType, value)) return;

    // Mark as recently recorded
    recentlyRecordedEvents.set(element, performance.now());

    const step = createStep(element, actionType, value);
    sendStep(step);
    trackAction(element, actionType, value);
  }

  /**
   * Record file upload
   */
  function recordFileUpload(element) {
    const files = element.files
      ? Array.from(element.files).map((f) => f.name)
      : [];
    if (files.length === 0) return;

    const step = createStep(element, ACTION_TYPES.UPLOAD, files);
    sendStep(step);
    trackAction(element, ACTION_TYPES.UPLOAD, files.join(","));
  }

  /**
   * Record scroll event (debounced)
   * Currently disabled - skipping scroll actions
   */
  function recordScroll(target, scrollData) {
    // TODO: Re-enable scroll recording when needed
    return;
  }

  /**
   * Record form submission
   */
  function recordSubmit(form) {
    const step = createStep(form, ACTION_TYPES.SUBMIT);
    sendStep(step);
  }

  /**
   * Record navigation
   */
  function recordNavigation(destinationUrl) {
    // Check if this navigation was triggered by a click (link or button) - if so, suppress the navigate step
    const timeSinceLastClick = performance.now() - lastClickTime;
    if (timeSinceLastClick < CLICK_TO_NAVIGATION_SUPPRESS_MS) {
      console.log(
        "[Recorder Enhanced] Navigation suppressed - caused by user click",
        {
          destinationUrl,
          timeSinceLastClick: timeSinceLastClick.toFixed(2),
        },
      );
      return; // Exit early - don't record the navigation step
    }

    // Record navigation with the destination URL
    sequenceNumber++;
    const step = {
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
      sequenceNumber,
      action: ACTION_TYPES.NAVIGATE,
      actionType: 3,
      field: {
        id: "",
        tagName: "",
        nodeName: "",
        nodeValue: "",
        className: "",
        textContent: "",
        data: "",
        type: "",
        role: "",
        name: "",
        value: "",
        placeholder: "",
        shadowRoot: false,
        labelForElement: "",
        innerHTML: "",
        outerHTML: "",
        parent1OuterHTML: "",
        parent2OuterHTML: "",
        parent3OuterHTML: "",
        absoluteXPath: "",
        nodeType: 1,
        href: destinationUrl || "",
        seLocators: [],
        parentElement: null,
        meaningfulName: "",
        uuid: crypto.randomUUID
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2),
      },
      screen: {
        url: destinationUrl || "",
        title: document.title,
        document: "",
      },
      additionalInfo: null,
      actionDescription: `Navigated to ${destinationUrl}`,
    };
    sendStep(step);
  }

  // ============================================================================
  // SHADOW DOM AND IFRAME SUPPORT
  // ============================================================================

  /**
   * Attach event listeners to a shadow root
   */
  function attachShadowRootListeners(shadowRoot) {
    if (!shadowRoot || !(shadowRoot instanceof ShadowRoot)) return;

    const ownerDoc = shadowRoot.host?.ownerDocument;
    const isInIframe = ownerDoc && ownerDoc !== document;
    console.log(
      "[Recorder Enhanced] Attaching listeners to shadow root",
      isInIframe ? "(inside iframe)" : "(main document)",
      shadowRoot.host?.tagName,
    );

    // Click events in shadow DOM
    shadowRoot.addEventListener(
      "click",
      (e) => {
        console.log(
          "[Recorder Enhanced] Shadow root click event",
          e.target?.tagName,
          isInIframe ? "(in iframe)" : "(main doc)",
        );
        if (!shouldRecord(performance.now(), { ignoreNavigating: true }))
          return;
        if (e[RECORDED_CLICK_FLAG]) return;
        e[RECORDED_CLICK_FLAG] = true;
        const target = getActualTarget(e);
        if (!target) return;
        recordClick({ target }, ACTION_TYPES.CLICK);
      },
      true,
    );

    // Input events in shadow DOM
    shadowRoot.addEventListener(
      "input",
      (e) => {
        if (!shouldRecord()) return;
        if (e[RECORDED_CLICK_FLAG]) return;
        // Skip if already recorded at document level
        const lastTime = recentlyRecordedEvents.get(e.target);
        if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
          return;
        }
        const element = e.target;
        const tagName = element.tagName;

        const suppressUntil = suppressInputsUntil.get(element);
        if (suppressUntil && performance.now() < suppressUntil) {
          return;
        }

        // Ignore non-form controls
        const isFormControl =
          tagName === "INPUT" ||
          tagName === "TEXTAREA" ||
          tagName === "SELECT" ||
          element.isContentEditable;
        if (!isFormControl) return;

        const value = getInputValue(element);

        if (element.type === "file") {
          recordFileUpload(element);
          return;
        }
        if (["range", "color"].includes(element.type)) {
          recordInput(element, value);
          return;
        }
        recordInputDebounced(element, value);
      },
      true,
    );

    // Change events in shadow DOM
    shadowRoot.addEventListener(
      "change",
      (e) => {
        if (!shouldRecord()) return;
        // Skip if already recorded at document level
        const lastTime = recentlyRecordedEvents.get(e.target);
        if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
          return;
        }
        const element = e.target;
        if (element instanceof HTMLSelectElement) {
          recordSelect(element, element.value);
        } else if (["checkbox", "radio"].includes(element.type)) {
          recordCheckRadio(element);
        } else {
          const value = getInputValue(element);
          recordInput(element, value);
        }
      },
      true,
    );

    // Focus out events in shadow DOM
    shadowRoot.addEventListener(
      "blur",
      (e) => {
        if (!shouldRecord()) return;
        if (e[RECORDED_CLICK_FLAG]) return;
        const suppressUntil = suppressInputsUntil.get(e.target);
        if (suppressUntil && performance.now() < suppressUntil) {
          return;
        }
        const element = e.target;
        const value = lastActions.get(element);
        if (value) {
          recordInput(element, value.value);
          lastActions.delete(element);
        }
      },
      true,
    );
  }

  /**
   * Attach event listeners to an iframe (same-origin only)
   */
  function attachIFrameListeners(iframe) {
    if (!iframe || iframe.tagName !== "IFRAME") return;

    try {
      // Check if iframe is same-origin (will throw if cross-origin)
      const iframeDoc = iframe.contentDocument;
      if (!iframeDoc) {
        console.warn(
          "[Recorder Enhanced] Cannot access iframe document (cross-origin):",
          iframe.src || iframe.id || "(no src/id)",
          "- Recorder should be injected via session.setPreloads",
        );
        return;
      }

      console.log(
        "[Recorder Enhanced] Attaching listeners to same-origin iframe:",
        iframe.src || iframe.id || "(no src/id)",
      );

      // Click events in iframe
      iframeDoc.addEventListener(
        "click",
        (e) => {
          console.log(
            "[Recorder Enhanced] Iframe document click event",
            e.target?.tagName,
            "composedPath length:",
            e.composedPath?.()?.length,
          );
          if (!shouldRecord()) return;
          if (e[RECORDED_CLICK_FLAG]) return;
          e[RECORDED_CLICK_FLAG] = true;
          const target = getActualTarget(e);
          if (!target) return;
          recordClick({ target }, ACTION_TYPES.CLICK);
        },
        true,
      );

      // Input events in iframe
      iframeDoc.addEventListener(
        "input",
        (e) => {
          if (!shouldRecord()) return;
          if (e[RECORDED_CLICK_FLAG]) return;
          const lastTime = recentlyRecordedEvents.get(e.target);
          if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
            return;
          }
          const element = e.target;
          const tagName = element.tagName.toUpperCase();

          const suppressUntil = suppressInputsUntil.get(element);
          if (suppressUntil && performance.now() < suppressUntil) {
            return;
          }

          // Ignore non-form controls
          const isFormControl =
            tagName === "INPUT" ||
            tagName === "TEXTAREA" ||
            tagName === "SELECT" ||
            element.isContentEditable;
          if (!isFormControl) return;

          const value = getInputValue(element);

          if (element.type === "file") {
            recordFileUpload(element);
            return;
          }
          if (["range", "color"].includes(element.type)) {
            recordInput(element, value);
            return;
          }
          recordInputDebounced(element, value);
        },
        true,
      );

      // Change events in iframe
      iframeDoc.addEventListener(
        "change",
        (e) => {
          if (!shouldRecord()) return;
          const lastTime = recentlyRecordedEvents.get(e.target);
          if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
            return;
          }
          const element = e.target;
          if (element instanceof HTMLSelectElement) {
            recordSelect(element, element.value);
          } else if (["checkbox", "radio"].includes(element.type)) {
            recordCheckRadio(element);
          } else {
            const value = getInputValue(element);
            recordInput(element, value);
          }
        },
        true,
      );

      // Focus out events in iframe
      iframeDoc.addEventListener(
        "blur",
        (e) => {
          if (!shouldRecord()) return;
          if (e[RECORDED_CLICK_FLAG]) return;
          const element = e.target;
          const suppressUntil = suppressInputsUntil.get(element);
          if (suppressUntil && performance.now() < suppressUntil) {
            return;
          }
          const pending = pendingInputs.get(element);
          if (pending) {
            clearTimeout(pending.timeoutId);
            const tagName = element.tagName.toUpperCase();
            const isFormControl =
              tagName === "INPUT" ||
              tagName === "TEXTAREA" ||
              tagName === "SELECT" ||
              element.isContentEditable;
            if (
              isFormControl &&
              !isDuplicate(element, ACTION_TYPES.INPUT, pending.value)
            ) {
              recordInput(element, pending.value);
            }
            pendingInputs.delete(element);
          }
        },
        true,
      );

      // Recursively attach listeners to nested iframes and shadow DOM within this iframe
      console.log(
        "[Recorder Enhanced] Scanning iframe for nested iframes and shadow DOM",
        iframe.src || iframe.id || "(no src/id)",
      );
      scanAndAttachToShadowAndIframes(iframeDoc);
    } catch (error) {
      console.warn(
        "[Recorder Enhanced] Cannot attach iframe listeners:",
        error.message,
      );
    }
  }

  /**
   * Walk the DOM tree and attach listeners to shadow roots and iframes
   */
  function scanAndAttachToShadowAndIframes(root = document) {
    try {
      // Handle Document objects - search the whole tree
      let searchRoot = root;
      if (root instanceof Document) {
        searchRoot = root.documentElement;
        if (!searchRoot) {
          console.warn(
            "[Recorder Enhanced] No documentElement found in document",
          );
          return;
        }
      } else if (
        !(searchRoot instanceof Element) &&
        !(searchRoot instanceof ShadowRoot)
      ) {
        console.warn(
          "[Recorder Enhanced] Invalid root for scanning:",
          typeof searchRoot,
        );
        return;
      }

      // Recursively walk the tree to find all shadow roots and iframes
      // We can't use querySelectorAll alone as shadow roots need recursive scanning
      function walkTree(node) {
        // Check if this node has a shadow root
        if (node.shadowRoot) {
          console.log(
            `[Recorder Enhanced] Found shadow root on ${node.tagName}`,
          );
          attachShadowRootListeners(node.shadowRoot);
          // Recursively scan the shadow root's contents
          scanAndAttachToShadowAndIframes(node.shadowRoot);
        }

        // Check if this is an iframe
        if (node.tagName && node.tagName.toUpperCase() === "IFRAME") {
          console.log(
            "[Recorder Enhanced] Found IFRAME element, attaching listeners",
          );
          attachIFrameListeners(node);
        }

        // Walk all child nodes
        for (const child of node.children || []) {
          if (child instanceof Element) {
            walkTree(child);
          }
        }
      }

      // Start walking from the search root
      if (searchRoot instanceof Element) {
        walkTree(searchRoot);
      } else if (searchRoot instanceof ShadowRoot) {
        // For shadow roots, walk all children
        for (const child of searchRoot.children) {
          if (child instanceof Element) {
            walkTree(child);
          }
        }
      }

      console.log(
        `[Recorder Enhanced] Completed scanning from ${root.constructor.name}`,
      );
    } catch (error) {
      console.warn("[Recorder Enhanced] Error scanning DOM:", error.message);
    }
  }

  /**
   * Watch for new shadow DOM and iframes added to the page
   */
  function watchForDynamicShadowAndIframes() {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          // Check added nodes for shadow roots and iframes
          for (const node of mutation.addedNodes) {
            if (node instanceof Element) {
              if (node.shadowRoot) {
                attachShadowRootListeners(node.shadowRoot);
                scanAndAttachToShadowAndIframes(node.shadowRoot);
              }
              if (node.tagName && node.tagName.toUpperCase() === "IFRAME") {
                console.log(
                  "[Recorder Enhanced] Mutation observer found IFRAME, attaching listeners",
                );
                // Small delay to let iframe content load
                setTimeout(() => {
                  attachIFrameListeners(node);
                  // Also watch for changes inside the iframe
                  try {
                    const iframeDoc = node.contentDocument;
                    if (iframeDoc) {
                      // Watch for dynamic elements in the iframe
                      const iframeObserver = new MutationObserver(
                        (iframeMutations) => {
                          for (const iframeMutation of iframeMutations) {
                            if (iframeMutation.type === "childList") {
                              for (const iframeNode of iframeMutation.addedNodes) {
                                if (iframeNode instanceof Element) {
                                  if (iframeNode.shadowRoot) {
                                    attachShadowRootListeners(
                                      iframeNode.shadowRoot,
                                    );
                                    scanAndAttachToShadowAndIframes(
                                      iframeNode.shadowRoot,
                                    );
                                  }
                                  if (
                                    iframeNode.tagName &&
                                    iframeNode.tagName.toUpperCase() ===
                                      "IFRAME"
                                  ) {
                                    console.log(
                                      "[Recorder Enhanced] Nested mutation found IFRAME",
                                    );
                                    setTimeout(
                                      () => attachIFrameListeners(iframeNode),
                                      100,
                                    );
                                  }
                                  scanAndAttachToShadowAndIframes(iframeNode);
                                }
                              }
                            }
                          }
                        },
                      );
                      iframeObserver.observe(iframeDoc.documentElement, {
                        childList: true,
                        subtree: true,
                      });
                    }
                  } catch (e) {
                    // Cross-origin iframe, ignore
                  }
                }, 100);
              }
              // Also check children
              scanAndAttachToShadowAndIframes(node);
            }
          }
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    console.log(
      "[Recorder Enhanced] Watching for dynamic shadow DOM and iframes",
    );
  }

  // ============================================================================
  // EVENT LISTENERS (Capture Phase)
  // ============================================================================

  // CLICK EVENTS
  document.addEventListener(
    "click",
    (e) => {
      const canRecord = shouldRecord(performance.now(), {
        ignoreNavigating: true,
      });
      console.log("[Recorder Enhanced] Click detected", {
        recording,
        shouldRecord: canRecord,
        target: e.target,
        tagName: e.target?.tagName,
        id: e.target?.id,
      });
      if (!canRecord) {
        console.log(
          "[Recorder Enhanced] Click ignored - recording not active or timing suppressed",
        );
        return;
      }
      if (e[RECORDED_CLICK_FLAG]) {
        console.log(
          "[Recorder Enhanced] Click ignored - already recorded by another listener",
        );
        return;
      }
      e[RECORDED_CLICK_FLAG] = true;
      const target = getActualTarget(e);
      if (!target) {
        console.log(
          "[Recorder Enhanced] Click ignored - could not determine target",
        );
        return;
      }

      recordClick({ target }, ACTION_TYPES.CLICK);
    },
    true, // Capture phase
  );

  // DOUBLE CLICK
  document.addEventListener(
    "dblclick",
    (e) => {
      if (!shouldRecord(performance.now(), { ignoreNavigating: true })) return;
      recordClick(e, ACTION_TYPES.DOUBLE_CLICK);
    },
    true,
  );

  // RIGHT CLICK (Context Menu)
  document.addEventListener(
    "contextmenu",
    (e) => {
      if (!shouldRecord(performance.now(), { ignoreNavigating: true })) return;
      recordClick(e, ACTION_TYPES.RIGHT_CLICK);
    },
    true,
  );

  // INPUT EVENTS (Debounced for text inputs)
  document.addEventListener(
    "input",
    (e) => {
      if (!shouldRecord()) return;
      if (e[RECORDED_CLICK_FLAG]) return;
      // Skip if already recorded in shadow DOM or iframe
      const lastTime = recentlyRecordedEvents.get(e.target);
      if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
        return;
      }

      const element = e.target;
      const tagName = element.tagName.toUpperCase();

      const suppressUntil = suppressInputsUntil.get(element);
      if (suppressUntil && performance.now() < suppressUntil) {
        return;
      }

      // Ignore non-form controls (e.g., button/div/span)
      const isFormControl =
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT" ||
        element.isContentEditable;
      if (!isFormControl) return;

      const value = getInputValue(element);

      // File inputs - record immediately
      if (element.type === "file") {
        recordFileUpload(element);
        return;
      }

      // Range/Color inputs - record immediately (visual feedback)
      if (["range", "color"].includes(element.type)) {
        recordInput(element, value);
        return;
      }

      // Text-like inputs - debounce
      if (
        [
          "text",
          "email",
          "password",
          "search",
          "tel",
          "url",
          "number",
          "textarea",
        ].includes(element.type) ||
        element.tagName === "TEXTAREA" ||
        element.contentEditable === "true"
      ) {
        recordInputDebounced(element, value);
        return;
      }

      // Other inputs - record immediately
      recordInput(element, value);
    },
    true,
  );

  // CHANGE EVENTS (for select, checkbox, radio, date/time)
  document.addEventListener(
    "change",
    (e) => {
      if (!shouldRecord()) return;
      // Skip if already recorded in shadow DOM or iframe
      const lastTime = recentlyRecordedEvents.get(e.target);
      if (lastTime && performance.now() - lastTime < EVENT_DEDUP_MS) {
        return;
      }

      const element = e.target;
      const value = getInputValue(element);

      // Clear any pending debounced input for this element
      const pending = pendingInputs.get(element);
      if (pending?.timeoutId) {
        clearTimeout(pending.timeoutId);
        pendingInputs.delete(element);
      }

      // Handle different input types
      if (element.tagName === "SELECT") {
        recordSelect(element, value);
      } else if (element.type === "checkbox" || element.type === "radio") {
        recordCheckRadio(element);
      } else if (element.type === "file") {
        recordFileUpload(element);
      } else if (
        ["date", "datetime-local", "time", "month", "week"].includes(
          element.type,
        )
      ) {
        recordInput(element, value);
      }
    },
    true,
  );

  // BLUR EVENTS (flush pending inputs)
  document.addEventListener(
    "blur",
    (e) => {
      if (!shouldRecord()) return;
      if (e[RECORDED_CLICK_FLAG]) return;

      const element = e.target;
      const suppressUntil = suppressInputsUntil.get(element);
      if (suppressUntil && performance.now() < suppressUntil) {
        return;
      }
      const pending = pendingInputs.get(element);

      if (pending) {
        clearTimeout(pending.timeoutId);

        // Ignore non-form controls (buttons, divs, spans, etc.)
        const tagName = element.tagName;
        const isFormControl =
          tagName === "INPUT" ||
          tagName === "TEXTAREA" ||
          tagName === "SELECT" ||
          element.isContentEditable;

        if (
          isFormControl &&
          !isDuplicate(element, ACTION_TYPES.INPUT, pending.value)
        ) {
          recordInput(element, pending.value);
        }
        pendingInputs.delete(element);
      }
    },
    true,
  );

  // FORM SUBMIT
  document.addEventListener(
    "submit",
    (e) => {
      if (!shouldRecord()) return;
      recordSubmit(e.target);
    },
    true,
  );

  // SCROLL EVENTS (debounced)
  window.addEventListener(
    "scroll",
    (e) => {
      if (!shouldRecord()) return;
      recordScroll(e.target, {
        x: window.scrollX || window.pageXOffset,
        y: window.scrollY || window.pageYOffset,
      });
    },
    true,
  );

  // DRAG & DROP
  let dragStartElement = null;

  document.addEventListener(
    "dragstart",
    (e) => {
      if (!shouldRecord()) return;
      dragStartElement = e.target;
      const step = createStep(e.target, ACTION_TYPES.DRAG_START);
      sendStep(step);
    },
    true,
  );

  document.addEventListener(
    "drop",
    (e) => {
      if (!shouldRecord() || !dragStartElement) return;
      const step = createStep(e.target, ACTION_TYPES.DRAG_END, null, {
        dragFrom: getSelector(dragStartElement),
        dragTo: getSelector(e.target),
      });
      sendStep(step);
      dragStartElement = null;
    },
    true,
  );

  // NAVIGATION EVENTS
  window.addEventListener("beforeunload", () => {
    navigating = true;
    flushPendingInputs();
  });

  window.addEventListener("load", () => {
    navigating = false;
    // Update tracked URLs when page finishes loading
    window.__atsUrlTracker.previousUrl = window.__atsUrlTracker.currentUrl;
    window.__atsUrlTracker.currentUrl = window.location.href;
    // Detect and emit platform type
    emitPlatformType();
  });

  // SPA Navigation Detection (History API)
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;

  history.pushState = function (...args) {
    if (shouldRecord()) {
      const newUrl = args[2] || location.href;
      recordNavigation(newUrl);
      window.__atsUrlTracker.previousUrl = window.__atsUrlTracker.currentUrl;
      window.__atsUrlTracker.currentUrl = newUrl;
      emitPlatformType();
    }
    return originalPushState.apply(this, args);
  };

  history.replaceState = function (...args) {
    if (shouldRecord()) {
      const newUrl = args[2] || location.href;
      recordNavigation(newUrl);
      window.__atsUrlTracker.currentUrl = newUrl;
      emitPlatformType();
    }
    return originalReplaceState.apply(this, args);
  };

  window.addEventListener("popstate", () => {
    if (shouldRecord()) {
      // popstate fires after the URL has changed, so location.href is already the destination
      const destinationUrl = location.href;
      recordNavigation(destinationUrl);
      window.__atsUrlTracker.previousUrl = window.__atsUrlTracker.currentUrl;
      window.__atsUrlTracker.currentUrl = destinationUrl;
      emitPlatformType();
    }
  });

  // ============================================================================
  // CLEANUP
  // ============================================================================
  window.addEventListener("unload", () => {
    flushPendingInputs();
  });

  // Detect and emit initial platform type on page load
  emitPlatformType();

  // Log initialization with frame context
  if (window.self !== window.top) {
    console.log(
      "[Recorder Enhanced] Initialized in iframe:",
      window.location.href,
    );
  } else {
    console.log(
      "[Recorder Enhanced] Initialized in main frame:",
      window.location.href,
    );
  }
} // End of guard block to prevent double injection
