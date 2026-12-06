import { AiChatCard } from "@/components/AiChatCard";
import { CalendarCard } from "@/components/CalendarCard";
import { DailyNoteCard } from "@/components/DailyNoteCard";
import { DotMatrixBackground } from "@/components/DotMatrixBackground";
import { FocusProvider } from "@/components/FocusProvider";
import { PomodoroCard } from "@/components/PomodoroCard";
import { ReviewModal } from "@/components/ReviewModal";
import { SettingsModal } from "@/components/SettingsModal";
import { TasksCard } from "@/components/TasksCard";
import { TelemetryHero } from "@/components/TelemetryHero";
import { YoutubePlayerCard } from "@/components/YoutubePlayerCard";
import { I18nProvider } from "@/lib/i18n";

export default function HomePage() {
  return (
    <I18nProvider>
      <FocusProvider>
        <DotMatrixBackground />
        <main className="relative z-10 min-h-dvh w-full p-3 sm:p-4 pb-6 lg:pb-4 flex flex-col items-center lg:h-dvh lg:justify-center lg:overflow-y-auto overflow-x-clip">
          <div className="bento-zoom bento-stagger w-full max-w-7xl my-auto grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            {/* LEFT COLUMN (7 cols): Telemetry, Tasks, Calendar, YouTube, Daily Note */}
            <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3 content-stretch">
              <TelemetryHero />
              <TasksCard />
              <CalendarCard />
              <YoutubePlayerCard />
              <DailyNoteCard />
            </div>

            {/* RIGHT COLUMN (5 cols): Pomodoro + AI Assistant */}
            <div className="lg:col-span-5 lg:relative">
              <div className="flex flex-col gap-3 lg:absolute lg:inset-0">
                <PomodoroCard />
                <AiChatCard />
              </div>
            </div>
          </div>
        </main>
        <SettingsModal />
        <ReviewModal />
      </FocusProvider>
    </I18nProvider>
  );
}
