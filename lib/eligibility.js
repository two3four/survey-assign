import { norm } from './normalize';

// A survey is not eligible while its Status Name contains this text.
// Admin may still assign it; staff can't start or submit it until the status changes.
export const NOT_ELIGIBLE_TEXT = 'جی آئی ایس';

export const isNotEligible = (row) => norm(String(row['Status Name'] || '')).includes(norm(NOT_ELIGIBLE_TEXT));
