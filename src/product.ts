// The product name lives here (and in package.json / README title) so a rename
// is a search-and-replace.
export const PRODUCT = {
  name: 'ActionGuard Phone',
  id: 'actionguard-phone',
  cli: 'ag-phone',
  version: '0.1.0',
} as const;

export const SNAPSHOT_FORMAT = 'actionguard-phone/snapshot@1';
export const REPORT_FORMAT = 'actionguard-phone/report@1';
export const INDICATORS_FORMAT = 'actionguard-phone/echap-indicators@1';
