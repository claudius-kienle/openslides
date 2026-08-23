export { fromInput, fromFileList, fromZip, fromHTML, findEntryCandidates, type Bundle, type EntryCandidate } from './bundle.ts';
export { inlineBundle, BundleTooLargeError, MAX_INLINED_BYTES, type InlineResult } from './inline.ts';
export { measureDeck, MeasureError, type MeasureOptions } from './measure.ts';
export { classify, type ClassifyOptions, type ClassifyResult } from './classify.ts';
export { Report, type ImportFinding, type Severity } from './report.ts';
export type { Measurement, MeasuredSlide, MeasuredNode, MeasuredPseudo } from './measurement.ts';
export { importRevealBundle, type ImportOptions, type ImportResult, type ImportStage } from './import.ts';
