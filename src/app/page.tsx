export default function HomePage() {
  return (
    <main className="min-h-screen dot-matrix-canvas p-4 flex items-center justify-center">
      <div className="w-full max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* LEFT COLUMN (7 cols): Telemetry, Tasks, Calendar, YouTube, Daily Note, Farm Đại-01 */}
        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3 content-stretch">
          <section className="md:col-span-2 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <p className="font-mono text-xs uppercase text-dark-outline">
              TELEMETRY HERO • READY
            </p>
            <h1 className="font-headline text-2xl text-dark-on-surface mt-1">
              Focus Center — Khung dự án đã khởi tạo
            </h1>
            <p className="text-sm text-dark-on-surface-variant mt-1">
              Bento Canvas 12 cột • Không Header, Sidebar, Footer • Sẵn sàng phát
              triển 8 module.
            </p>
          </section>

          <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              NHIỆM VỤ HÔM NAY
            </h2>
          </section>

          <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              LỊCH &amp; HOVER TUẦN NÀY
            </h2>
          </section>

          <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              ÂM NHẠC • YOUTUBE
            </h2>
          </section>

          <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              GHI CHÚ MỖI NGÀY
            </h2>
          </section>

          <section className="md:col-span-2 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              NÔNG TRẠI TỰ HÀNH • ĐẠI-01
            </h2>
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Pomodoro + AI Assistant */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              POMODORO • TẬP TRUNG
            </h2>
          </section>

          <section className="flex-1 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5">
            <h2 className="font-mono text-xs uppercase text-dark-outline">
              TRỢ LÝ AI CÁ NHÂN
            </h2>
          </section>
        </div>
      </div>
    </main>
  );
}
