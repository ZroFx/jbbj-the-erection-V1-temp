import { create } from "zustand";

interface DialogState {
  missionOpen: boolean;
  tokenOpen: boolean;
  openMission: () => void;
  closeMission: () => void;
  openToken: () => void;
  closeToken: () => void;
}

/** Open/closed state for the site-wide Mission and Token info popups. */
export const useDialogStore = create<DialogState>((set) => ({
  missionOpen: false,
  tokenOpen: false,
  openMission: () => set({ missionOpen: true }),
  closeMission: () => set({ missionOpen: false }),
  openToken: () => set({ tokenOpen: true }),
  closeToken: () => set({ tokenOpen: false }),
}));
