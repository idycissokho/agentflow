/** Small UI state shared by the header Run button, the side panel and the chat. */
import { create } from 'zustand'

interface UiState {
  /** Message being typed in the chat (the Run button sends it). */
  draft: string
  setDraft: (draft: string) => void
  /** Incremented to open the "Exécution" tab and focus the message box. */
  runPanelTick: number
  openRunPanel: () => void
}

export const useUiStore = create<UiState>()((set) => ({
  draft: '',
  setDraft: (draft) => {
    set({ draft })
  },
  runPanelTick: 0,
  openRunPanel: () => {
    set((s) => ({ runPanelTick: s.runPanelTick + 1 }))
  },
}))
