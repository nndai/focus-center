export type Locale = "en" | "vi";

export interface Messages {
  meta: {
    title: string;
    description: string;
  };
  common: {
    guest: string;
    owner: string;
    today: string;
    save: string;
    cancel: string;
    close: string;
    loading: string;
  };
  hero: {
    settingsOwnerTitle: string;
    settingsGuestTitle: string;
    openSettingsAria: string;
    weekLabel: string;
    loadingDate: string;
    yearLabel: string;
    dayLabel: string;
    daySuffix: string;
    loadingWeather: string;
    humidityLabel: string;
    windLabel: string;
    defaultGreeting: string;
  };
  tasks: {
    title: string;
    prevDayAria: string;
    nextDayAria: string;
    add: string;
    yesterdayUnfinished: (count: number) => string;
    carryAll: string;
    carryOne: string;
    inputPlaceholder: string;
    timeTitle: string;
    emptyForDate: (shortDate: string) => string;
    saveEditAria: string;
    cancelEditAria: string;
    carriedTag: string;
    editAria: string;
    deleteAria: string;
  };
  calendar: {
    weekdays: [string, string, string, string, string, string, string];
    prevMonthAria: string;
    nextMonthAria: string;
    monthHeader: (month: number, year: number) => string;
    analyticsTitle: string;
    analyticsBtn: string;
    thisWeek: string;
    doneCount: (done: number, total: number) => string;
    emptyDay: string;
    moreTasks: (count: number) => string;
  };
  notes: {
    title: string;
    prevDayAria: string;
    nextDayAria: string;
    saved: string;
    saving: string;
    error: string;
    placeholder: string;
  };
  youtube: {
    title: string;
    playlistBtn: string;
    emptyVideo: string;
    modalTitle: string;
    savedChannels: (count: number) => string;
    addLink: string;
    closeAria: string;
    urlPlaceholder: string;
    titlePlaceholder: string;
    invalidLink: string;
    deleteTrackAria: string;
    modeOnce: string;
    modeRepeatOne: string;
    modeLoopList: string;
    modeShuffle: string;
  };
  pomodoro: {
    title: string;
    decreaseFocusAria: string;
    increaseFocusAria: string;
    decreaseBreakAria: string;
    increaseBreakAria: string;
    decreaseFocusTitle: string;
    increaseFocusTitle: string;
    decreaseBreakTitle: string;
    increaseBreakTitle: string;
    statusFocus: string;
    statusBreak: string;
    statusReady: string;
    pause: string;
    start: string;
    startBreak: string;
    resetAria: string;
    sessionsBadge: (count: number) => string;
    sessionsBadgeTitle: (count: number) => string;
    sloganLoading: string;
    completedTodayPrefix: string;
    completedTodaySuffix: string;
    summaryFormat: (focusMin: number, breakMin: number) => string;
  };
  chat: {
    title: string;
    ownerStats: (done: number, total: number, memories: number) => string;
    guestStats: (remaining: number) => string;
    resetTitle: string;
    resetDone: string;
    resetBtn: string;
    welcomeTitle: string;
    welcomeSubtitle: string;
    suggestions: [string, string, string];
    providerErrorTitle: string;
    providerErrorFallback: string;
    newContextDivider: string;
    thinking: string;
    closeErrorAria: string;
    inputPlaceholder: string;
    sendAria: string;
    stopAria: string;
    guestQuotaError: string;
    connectionError: string;
  };
  review: {
    title: string;
    thisWeek: string;
    thisMonth: string;
    closeAria: string;
    loading: string;
    totalTasks: string;
    completed: string;
    efficiency: string;
    pomodoro: string;
    dailyProgress: string;
    bestDay: (date: string, done: number, total: number) => string;
    unfinished: (count: number) => string;
    askAiBtn: string;
    aiPromptWithReport: (
      period: "week" | "month",
      from: string,
      to: string,
      completed: number,
      total: number,
      rate: number,
      sessions: number,
      mins: number
    ) => string;
    aiPromptFallback: (period: "week" | "month") => string;
  };
  settings: {
    title: string;
    shortcutHint: string;
    closeAria: string;
    appearanceTitle: string;
    languageTitle: string;
    languageEn: string;
    languageVi: string;
    dayResetTitle: string;
    dayResetHint: (hour: number) => string;
    darkMode: string;
    lightMode: string;
    customColorTitle: string;
    customColorAria: string;
    resetDefault: string;
    sessionStatus: string;
    ownerBadge: string;
    guestBadge: string;
    guestDescription: string;
    passwordPlaceholder: string;
    unlocking: string;
    unlock: string;
    ownerSyncedNote: string;
    logout: string;
    profileWeatherTitle: string;
    displayName: string;
    cityPlaceholder: string;
    latPlaceholder: string;
    lonPlaceholder: string;
    saving: string;
    saveSettings: string;
    savedMsg: string;
    saveError: string;
    versionLabel: string;
  };
}
