// GUARDED FILES. A change to one of these ships with a test and a note to Blueprint (AGENTS.md, line 6).
// Blueprint's compiler and runner read what these files produce, so a change here can stop a work order on
// Blueprint's side while every test here passes. This list is the one place that says which files they are
// (work order of 14 December 2026, third part, change 8); the README names it and lists the files.
//
// PURE: a list of paths. Nothing here is read at run time.

export const GUARDED_FILES = [
  // what a contract holds when it is emitted, and when an emit is refused
  'src/lib/emit-core.ts',
  // the processes a project can follow, with the stage pack of each
  'src/lib/processes.ts',
  // where a project is in its run, read from the data
  'src/lib/progress.ts',
  // the machine route that emits a contract
  'src/app/api/emit/route.ts',
  // where Blueprint's runner posts the status of a run
  'src/app/api/run-status/route.ts',
] as const
