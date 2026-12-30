/** An error with the exit code that bin/databook.js ends with. */
export function failure(message, exitCode = 2) {
  return Object.assign(new Error(message), { exitCode });
}
