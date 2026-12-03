import { CalendarCard } from "@/components/CalendarCard";
import { DailyNoteCard } from "@/components/DailyNoteCard";
import { FocusProvider } from "@/components/FocusProvider";
import { PomodoroCard } from "@/components/PomodoroCard";
import { ReviewModal } from "@/components/ReviewModal";
import { SettingsModal } from "@/components/SettingsModal";
import { TasksCard } from "@/components/TasksCard";
import { TelemetryHero } from "@/components/TelemetryHero";
import { YoutubePlayerCard } from "@/components/YoutubePlayerCard";

export default function HomePage() {
  return (
    <FocusProvider>
      <main className="min-h-screen dot-matrix-canvas p-4 flex items-center justify-center">
        <div className="w-full max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* LEFT COLUMN (7 cols): Telemetry, Tasks, Calendar, YouTube, Daily Note, Farm Đại-01 */}
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3 content-stretch">
            <TelemetryHero />
            <TasksCard />
            <CalendarCard />
            <YoutubePlayerCard />
            <DailyNoteCard />
            <section className="md:col-span-2 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
              <h2 className="font-mono text-[11px] uppercase text-dark-outline">
                NÔNG TRẠI TỰ HÀNH • ĐẠI-01 (Đang hoàn thiện)
              </h2>
            </section>
          </div>

          {/* RIGHT COLUMN (5 cols): Pomodoro + AI Assistant */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <PomodoroCard />
            <section className="flex-1 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
              <h2 className="font-mono text-[11px] uppercase text-dark-outline">
                TRỢ LÝ AI CÁ NHÂN (Đang hoàn thiện)
              </h2>
            </section>
          </div>
        </div>
      </main>
      <SettingsModal />
      <ReviewModal />
    </FocusProvider>
  );
}
