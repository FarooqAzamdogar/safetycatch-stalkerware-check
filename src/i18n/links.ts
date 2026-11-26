// External links used in reports and help text. Every link was opened and
// checked on 2026-11-26 (see docs/links.md). Prefer official directories over
// printing phone numbers we cannot keep verified.

export const LINKS = {
  casSurvivors: 'https://stopstalkerware.org/stalkerware-detection-removal-and-prevention/',
  casGetHelp: 'https://stopstalkerware.org/resources/',
  lila: 'https://lila.help/',
  wave: 'https://www.wave-network.org/find-help/',
  nnedv: 'https://www.techsafety.org/resources-survivors',
  nnedvSpyware: 'https://www.techsafety.org/spyware-and-stalkerware-phone-surveillance',
  nnedvPlan: 'https://www.techsafety.org/resources-survivors/technology-safety-plan',
  nnedvDocs: 'https://www.techsafety.org/documentationtips',
  ceta: 'https://www.ceta.tech.cornell.edu/resources',
  hotline: 'https://www.thehotline.org/',
  refuge: 'https://refugetechsafety.org/',
  platformTools: 'https://developer.android.com/tools/releases/platform-tools',
  devOptions: 'https://developer.android.com/studio/debug/dev-options',
  oemUsb: 'https://developer.android.com/studio/run/oem-usb',
  deviceSetup: 'https://developer.android.com/studio/run/device',
  playProtect: 'https://support.google.com/googleplay/answer/2812853',
  advancedProtection: 'https://support.google.com/android/answer/16339980',
  androidVersion: 'https://support.google.com/android/answer/7680439',
  echap: 'https://github.com/AssoEchap/stalkerware-indicators',
  ccBy4: 'https://creativecommons.org/licenses/by/4.0/',
} as const;

export type LinkId = keyof typeof LINKS;

/** Help links shown in the safety section of every report, in order. */
export const SAFETY_LINKS: readonly LinkId[] = [
  'casGetHelp',
  'casSurvivors',
  'lila',
  'wave',
  'nnedv',
  'nnedvSpyware',
  'nnedvPlan',
  'nnedvDocs',
  'ceta',
  'hotline',
  'refuge',
];
