/**
 * The globals every lockgate sandbox provides besides the JavaScript language itself.
 * Anything else a script names (`fetch`, `setTimeout`, `process`) is a type error,
 * which tells the model before the run that the sandbox does not have it.
 */
export const SANDBOX_GLOBALS = `
declare const console: {
  log(...values: unknown[]): void;
  info(...values: unknown[]): void;
  debug(...values: unknown[]): void;
  warn(...values: unknown[]): void;
  error(...values: unknown[]): void;
};
`;
