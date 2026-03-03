const http = require("http");
const net = require("net");

/**
 * Checks if an HTTP URL is accessible
 * @param {string} url - URL to check
 * @param {number} timeout - Timeout in milliseconds (default 1500)
 * @returns {Promise<boolean>} - True if HTTP response received
 */
function checkHttp(url, timeout = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(timeout, () => {
      req.destroy();
      resolve(false);
    });
  });
}

/**
 * Waits for HTTP endpoint to become healthy
 * @param {string} url - URL to check
 * @param {number} retries - Number of retry attempts (default 10)
 * @param {number} delay - Delay between retries in ms (default 1000)
 * @returns {Promise<boolean>} - True if healthy response received
 */
async function waitForHealth(url, retries = 10, delay = 1000) {
  for (let i = 0; i < retries; i++) {
    if (await checkHttp(url)) return true;
    await new Promise((r) => setTimeout(r, delay));
  }
  return false;
}

/**
 * Checks if a port is open/listening
 * @param {string} port - Port number to check
 * @param {string} host - Host address (default 127.0.0.1)
 * @param {number} timeout - Timeout in milliseconds (default 1000)
 * @returns {Promise<boolean>} - True if port is open
 */
function checkPortOpen(port, host = "127.0.0.1", timeout = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;

    const cleanup = () => {
      if (done) return;
      done = true;
      try {
        socket.destroy();
      } catch {}
    };

    socket.setTimeout(timeout);
    socket.once("connect", () => {
      cleanup();
      resolve(true);
    });
    socket.once("timeout", () => {
      cleanup();
      resolve(false);
    });
    socket.once("error", () => {
      cleanup();
      resolve(false);
    });
    try {
      socket.connect(port, host);
    } catch {
      cleanup();
      resolve(false);
    }
  });
}

/**
 * Waits for Java service to be ready
 * @param {number} port - Port number to check (default 8088)
 * @param {number} retries - Number of retries (default 60)
 * @param {number} delay - Delay between retries in ms (default 1000)
 * @returns {Promise<boolean>} - True if service is ready
 */
function buildJavaCandidates(port) {
  const base = `http://localhost:${port}`;
  const base127 = `http://127.0.0.1:${port}`;
  return [
    `${base}/raptor/app/version`,
    `${base127}/raptor/app/version`,
    `${base}/`,
    `${base127}/`,
    `${base}/actuator/health`,
    `${base127}/actuator/health`,
  ];
}

async function waitForJavaReady(port = 8088, retries = 60, delay = 1000) {
  const candidates = buildJavaCandidates(port);
  for (let i = 0; i < retries; i++) {
    for (const u of candidates) {
      if (await checkHttp(u)) return true;
    }
    await new Promise((r) => setTimeout(r, delay));
  }
  return false;
}

/**
 * Waits for SAP service to be ready
 * @param {number} port - Port number to check (default 8000)
 * @param {number} retries - Number of retries (default 60)
 * @param {number} delay - Delay between retries in ms (default 1000)
 * @returns {Promise<boolean>} - True if service is ready
 */
function buildSapCandidates(port) {
  const base = `http://localhost:${port}`;
  const base127 = `http://127.0.0.1:${port}`;
  return [
    `${base}/api/healthcheck/`,
    `${base127}/api/healthcheck/`,
    `${base}/health`,
    `${base127}/health`,
    `${base}/`,
    `${base127}/`,
  ];
}

async function waitForSapReady(port = 8000, retries = 60, delay = 1000) {
  const candidates = buildSapCandidates(port);
  for (let i = 0; i < retries; i++) {
    for (const u of candidates) {
      if (await checkHttp(u)) return true;
    }
    await new Promise((r) => setTimeout(r, delay));
  }
  return false;
}

/**
 * Waits for a port to close
 * @param {number} port - Port to check
 * @param {number} retries - Number of retries (default 20)
 * @param {number} delay - Delay between retries in ms (default 500)
 * @returns {Promise<boolean>} - True if port is closed
 */
async function waitForPortClose(port, retries = 20, delay = 500) {
  for (let i = 0; i < retries; i++) {
    const open = await checkPortOpen(port);
    if (!open) return true;
    await new Promise((r) => setTimeout(r, delay));
  }
  return false;
}

module.exports = {
  checkHttp,
  waitForHealth,
  checkPortOpen,
  waitForJavaReady,
  waitForSapReady,
  buildJavaCandidates,
  buildSapCandidates,
  waitForPortClose,
};
