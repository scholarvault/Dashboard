export const scanRates = { parse: 2, extract: 4 } as const;
export type ScanMode = keyof typeof scanRates;
export const maxScanPages = 20;
export const maxScanBytes = 10 * 1024 * 1024;
export const cvSections = ["positions","education","journals","conferences","talks","teaching","grants","patents","reviewing","awards"] as const;
export type ScanEntry = {section:typeof cvSections[number];title:string;year:string};
export type ScanOutput = {text:string;entries:ScanEntry[]};
