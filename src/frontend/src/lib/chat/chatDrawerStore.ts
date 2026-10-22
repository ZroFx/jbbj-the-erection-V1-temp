import { setDrawerTarget } from "@/lib/ascension/sceneOffset";
import { create } from "zustand";

interface ChatDrawerState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

/**
 * Open/closed target of the sidecar chat drawer (closed by default). Changing
 * it retargets the shared spring in sceneOffset, which the drawer and every
 * scene layer read each frame.
 */
export const useChatDrawerStore = create<ChatDrawerState>((set, get) => ({
  open: false,
  setOpen: (open) => {
    setDrawerTarget(open);
    set({ open });
  },
  toggle: () => {
    const next = !get().open;
    setDrawerTarget(next);
    set({ open: next });
  },
}));
