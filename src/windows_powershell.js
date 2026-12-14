// Helpers have no interactive console. Keep windowsHide at the process
// boundary and set the PowerShell host style before -Command / -File.
// User-facing desktop applications are launched separately.
export const BACKGROUND_PS_ARGS = Object.freeze([
  '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden',
]);
