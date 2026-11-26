// The product name lives here (and in package.json / README title) so a rename
// is a search-and-replace.
export const PRODUCT = {
  name: 'SafetyCatch Phone',
  id: 'safetycatch-stalkerware-check',
  cli: 'safetycatch-phone',
  version: '0.1.0',
} as const;

export const SNAPSHOT_FORMAT = 'safetycatch-stalkerware-check/snapshot@1';
export const REPORT_FORMAT = 'safetycatch-stalkerware-check/report@1';
export const INDICATORS_FORMAT = 'safetycatch-stalkerware-check/echap-indicators@1';
