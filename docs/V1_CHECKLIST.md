# Focus Center (AetherOS) — V1 Checklist

## Branch 1: `feat/core-backend-and-settings`
- [x] Khởi tạo kế hoạch & checklist V1
- [x] Date, Settings, Farm helpers (`src/lib/date.ts`, `src/lib/settings.ts`, `src/lib/farm.ts`)
- [x] Settings, Weather, Tasks, Daily Notes APIs
- [x] YouTube, Pomodoro, Farm, Analytics APIs + Unit Tests
- [x] Verify (`typecheck`, `test`, `build`) & merge vào `main`

## Branch 2: `feat/bento-ui-core-modules`
- [ ] Guest store (`localStorage`), `FocusProvider`, `TelemetryHero`, `SettingsModal`
- [ ] `TasksCard`, `CalendarCard` (hover tuần này), `ReviewModal`
- [ ] `YoutubePlayerCard`, `DailyNoteCard`, `PomodoroCard` (chỉnh giờ trực tiếp)
- [ ] Verify (`typecheck`, `test`, `build`) & merge vào `main`

## Branch 3: `feat/mini-farm-dai01`
- [ ] Autonomous Mini-Farm Engine (`src/lib/farm-engine.ts`) + Unit Tests
- [ ] Canvas 2D UI (`src/components/MiniFarmCard.tsx`)
- [ ] Verify (`typecheck`, `test`, `build`) & merge vào `main`

## Branch 4: `feat/ai-personal-assistant`
- [ ] OpenAI-compatible AI Chat API + Silent DB CRUD Tools + Tests
- [ ] ChatGPT-style `AiChatCard` + hoàn thiện Pure Bento `page.tsx`
- [ ] Verify (`typecheck`, `test`, `build`) & merge vào `main`

## Final Verification
- [ ] Kiểm tra API (`health`, `auth`, `401` Guest isolation, `weather`)
- [ ] Kiểm tra trực tiếp trên trình duyệt (Guest mode + Owner mode)
