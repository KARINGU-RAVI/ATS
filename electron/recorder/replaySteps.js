async function replaySteps(view, steps) {
  for (const step of steps) {
    if (step.action === "click") {
      await view.webContents.executeJavaScript(`
        document.querySelector(${JSON.stringify(step.selector)})?.click();
      `);
    }

    if (step.action === "input") {
      await view.webContents.executeJavaScript(`
        const el = document.querySelector(${JSON.stringify(step.selector)});
        if (el) {
          el.value = ${JSON.stringify(step.value)};
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      `);
    }

    await new Promise((r) => setTimeout(r, 500));
  }
}

module.exports = { replaySteps };
