const path = require("path");
const fs = require("fs");
const os = require("os");
const util = require("util");
const dotenv = require("dotenv");
const winston = require("winston");
let DailyRotateFile;
try {
  DailyRotateFile = require("winston-daily-rotate-file");
} catch (e) {
  DailyRotateFile = null;
}
const morgan = require("morgan");

function initLogger(app) {
  try {
    const envPath = path.join(app.getAppPath ? app.getAppPath() : process.cwd(), ".env");
    dotenv.config({ path: envPath });
  } catch (e) {}

  const isDev = process.env.NODE_ENV === "development" || !app.isPackaged;

  const base =
    process.env.APP_LOG_DIR ||
    (isDev ? (app.getAppPath ? app.getAppPath() : __dirname) : (app.getPath && app.getPath("userData") ? app.getPath("userData") : os.tmpdir()));

  const LOG_DIR = path.join(base, "logs");
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

  // prefer daily rotate transport if available, otherwise fallback to a dated file per run/day
  let fileTransport;
  if (DailyRotateFile) {
    fileTransport = new DailyRotateFile({
      filename: path.join(LOG_DIR, "main-%DATE%.json"),
      datePattern: "YYYY-MM-DD",
      zippedArchive: false,
      maxSize: "10m",
      maxFiles: "30d",
      format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
    });
  } else {
    // fallback: write to a file named with today's date (no automatic rotation)
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    fileTransport = new winston.transports.File({
      filename: path.join(LOG_DIR, `main-${today}.json`),
      maxsize: 10 * 1024 * 1024,
      format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
    });
  }

  const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || (process.env.DEBUG_ELECTRON === "true" ? "debug" : "info"),
    transports: [
      fileTransport,
      new winston.transports.Console({
        format: winston.format.combine(winston.format.colorize(), winston.format.simple()),
      }),
    ],
  });

  function _fmtArgs(args) {
    return args
      .map((a) => {
        if (a instanceof Error) return a.stack || a.message;
        if (typeof a === "string") return a;
        try {
          return util.inspect(a, { depth: null });
        } catch {
          return String(a);
        }
      })
      .join(" ");
  }

  const L = {
    info: (...args) => logger.info(_fmtArgs(args)),
    warn: (...args) => logger.warn(_fmtArgs(args)),
    error: (...args) => logger.error(_fmtArgs(args)),
    debug: (...args) => {
      if (process.env.DEBUG_ELECTRON === "true" || process.env.DEBUG_LOG === "true") {
        logger.debug(_fmtArgs(args));
      }
    },
  };

  const morganStream = { write: (msg) => logger.info(msg.trim()) };

  return { L, morganStream, LOG_DIR, winstonInstance: logger };
}

module.exports = { initLogger };