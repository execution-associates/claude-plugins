interface ImportMetaEnv {
  // The real backend's origin; without it the app runs on the mock API.
  readonly VITE_API_URL?: string
  // Notes: which board, and whether this build joins it live (build:notes).
  readonly VITE_BOARD_ID?: string
  readonly VITE_BOARD_LIVE?: string
  readonly VITE_BUILD_ID?: string
}
