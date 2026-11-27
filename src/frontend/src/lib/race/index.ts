export {
  RACE_DEFAULTS,
  RACE_SETTING_LIMITS,
  TRACK_LENGTH_UNITS,
  LANE_HALF_WIDTH,
  MIN_HALF_WIDTH,
} from "./config";
export type { RaceSettings, RaceSettingKey } from "./config";
export {
  useRaceSettings,
  setRaceSetting,
  resetRaceSettings,
} from "./raceSettings";
export {
  useRaceStore,
  raceFrame,
  setRaceHalfWidth,
  formatRaceTime,
  isRaceActive,
  getPersonalBest,
} from "./raceStore";
export type { RaceStatus, RaceKey, RaceInputState } from "./raceStore";
export { useRaceLoop, GO_DISPLAY_SEC } from "./useRaceLoop";
export {
  useRaceInput,
  setRaceTouchVector,
  setRaceTouchBoost,
} from "./useRaceInput";
export {
  generateTrack,
  obstacleX,
  obstacleRange,
  quantizeHalfWidth,
} from "./track";
export type { Obstacle, Track, ObstacleType, TrackSection } from "./track";
