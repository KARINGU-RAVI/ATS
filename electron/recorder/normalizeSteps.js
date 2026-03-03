const { URL } = require("url");

function normalizeSteps(steps) {
  return steps.map((s, index) => {
    let urlObj = null;
    let page = null;
    let fullUrl = null;
    if (typeof s.url === "string" && s.url.trim()) {
      try {
        urlObj = new URL(s.url);
        page = urlObj.pathname;
        fullUrl = s.url;
      } catch (e) {
        page = null;
        fullUrl = s.url || null;
      }
    }
    return {
      step: index + 1,
      action: s.type, // click | input
      target: s.label || s.selector, // human readable
      selector: s.selector,
      value: s.value ?? null,
      page,
      fullUrl,
    };
  });
}

function buildContext(steps) {
  const pages = [...new Set(steps.map((s) => s.page))];

  const inputs = steps
    .filter((s) => s.action === "input")
    .map((s) => ({
      label: s.target,
      selector: s.selector,
      page: s.page,
    }));

  return {
    pages,
    inputs,
    totalSteps: steps.length,
  };
}

module.exports = {
  normalizeSteps,
  buildContext,
};
