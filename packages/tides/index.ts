// Tides: settings that rise and fall slowly over many Songs, each by an
// envelope of its own. Each lives in a folder of its own here: its arkku
// record (tide.md) and what it moves (actions.ts). See plans/2026-11-15-tides.md.

export { checkEnvelope, checkNoise, validRange, valueAt, readTides, applyTides, easyTides, positionOf, tide, tidesHome, type Moves, type Tide, type TideOverride, type TideOverrides, type TideReading, type TideRecord } from './lib/tides.js'
export { cycleAt, readAt, wanderAt, type Envelope, type Phase, type Reading } from './lib/envelope.js'
export { fileOf, formatTideActions, formatTideRecord, movable, refuseTide, type TideFile } from './lib/record.js'
