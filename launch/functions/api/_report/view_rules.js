// The parts of the new report page that wait for the founder. Each is one small thing to fill in or change, here and nowhere else.
// Nothing in this file is a number or a word the reader sees as a fact: it only decides what is shown.

// "A top university always counts and is always shown" (build plan). The founder has not said which universities.
// Two ways to fill it in, either or both:
//   TOP_UNIVERSITIES: a list of names; an item whose text names one of them counts.
//   TRUST_READING: when true, an item the reading itself marked as a university (its `kind` says so) counts.
// With the list empty and TRUST_READING true, the reading decides.
export const TOP_UNIVERSITIES = [];
export const TRUST_READING = true;

// What "What's exceptional" shows. Two or four cards, never three, never more than four (build plan). Written here so the
// numbers are in one place.
export const EXCEPTIONAL = { allowed: [2, 4], max: 4 };

// Your raise: five firms in the table, then the "more" row (build plan, answer 9 of step 0).
export const RAISE_FIRMS = 5;

// The Investors list a founder opens from "See all N firms". N is gold plus green only.
export const INVESTORS_PATH = '/investors/';

// Score ranges: 0-1, 1-2 ... 9-10. A score on the line between two ranges belongs to the higher one; 10 belongs to 9-10.
export const RANGES = Array.from({ length: 10 }, (_, i) => `${i}-${i + 1}`);
export function rangeOf(score) {
  const n = Number(score);
  if (score == null || !Number.isFinite(n)) return null;
  const i = Math.min(9, Math.max(0, Math.floor(n)));
  return RANGES[i];
}
